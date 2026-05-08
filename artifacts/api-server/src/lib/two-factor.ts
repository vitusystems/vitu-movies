import { randomInt, createHash } from "crypto";
import nodemailer from "nodemailer";
import { db, twoFactorCodesTable } from "@workspace/db";
import { and, eq, gt } from "drizzle-orm";
import { logger } from "./logger";

const CODE_TTL_MIN = 10;
const VERIFIED_TTL_MS = 12 * 60 * 60 * 1000; // 12h max session

// Server-side verified set keyed by `${clerkUserId}:${clerkSessionId}` -> expiresAt
const verifiedSessions = new Map<string, number>();

function sweepVerified() {
  const now = Date.now();
  for (const [k, v] of verifiedSessions) if (v <= now) verifiedSessions.delete(k);
}

export function markSessionVerified(clerkUserId: string, clerkSessionId: string): void {
  sweepVerified();
  verifiedSessions.set(`${clerkUserId}:${clerkSessionId}`, Date.now() + VERIFIED_TTL_MS);
}

export function isSessionVerified(clerkUserId: string, clerkSessionId: string): boolean {
  sweepVerified();
  const exp = verifiedSessions.get(`${clerkUserId}:${clerkSessionId}`);
  return !!exp && exp > Date.now();
}

export function clearSessionVerified(clerkUserId: string, clerkSessionId: string): void {
  verifiedSessions.delete(`${clerkUserId}:${clerkSessionId}`);
}

const transporter = nodemailer.createTransport({
  host: "smtp.mailersend.net",
  port: 587,
  secure: false,
  auth: { user: process.env.SMTP_USERNAME, pass: process.env.SMTP_PASSWORD },
});

function hashCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

function genCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export async function issueTwoFactorCode(opts: { clerkUserId: string; email: string; userName?: string | null }): Promise<void> {
  const code = genCode();
  const expiresAt = new Date(Date.now() + CODE_TTL_MIN * 60 * 1000);
  await db.insert(twoFactorCodesTable).values({
    clerkUserId: opts.clerkUserId,
    email: opts.email,
    codeHash: hashCode(code),
    expiresAt,
  });
  try {
    await transporter.sendMail({
      from: `"Vitu Movies" <${process.env.SMTP_USERNAME}>`,
      to: opts.email,
      subject: `Your Vitu Movies verification code: ${code}`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;background:#0a0f0a;color:#e5e7eb;padding:32px;border-radius:12px;">
          <h1 style="color:#4ade80;margin:0 0 6px;">Vitu Movies</h1>
          <p style="color:#9ca3af;margin:0 0 24px;">Sign-in verification</p>
          <p>Hi${opts.userName ? ` <strong>${opts.userName}</strong>` : ""},</p>
          <p>Use the code below to finish signing in. It expires in ${CODE_TTL_MIN} minutes.</p>
          <div style="text-align:center;margin:28px 0;">
            <span style="display:inline-block;background:#1a2e1a;border:1px solid #4ade8030;color:#4ade80;font-size:36px;letter-spacing:10px;padding:18px 28px;border-radius:10px;font-family:'Courier New',monospace;font-weight:bold;">${code}</span>
          </div>
          <p style="color:#9ca3af;font-size:13px;">If you did not try to sign in, ignore this email and consider changing your password.</p>
        </div>
      `,
    });
    logger.info({ to: opts.email }, "2FA code email sent");
  } catch (err) {
    logger.error({ err }, "Failed to send 2FA code email");
    throw new Error("Failed to send verification email");
  }
}

export async function verifyTwoFactorCode(opts: { clerkUserId: string; code: string }): Promise<boolean> {
  if (!/^\d{6}$/.test(opts.code)) return false;
  const codeHash = hashCode(opts.code);
  const now = new Date();
  const [row] = await db
    .select()
    .from(twoFactorCodesTable)
    .where(
      and(
        eq(twoFactorCodesTable.clerkUserId, opts.clerkUserId),
        eq(twoFactorCodesTable.codeHash, codeHash),
        eq(twoFactorCodesTable.consumed, false),
        gt(twoFactorCodesTable.expiresAt, now),
      ),
    )
    .limit(1);
  if (!row) return false;
  await db.update(twoFactorCodesTable).set({ consumed: true }).where(eq(twoFactorCodesTable.id, row.id));
  return true;
}
