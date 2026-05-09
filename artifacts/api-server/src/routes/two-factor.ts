import { Router } from "express";
import { getAuth } from "@clerk/express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { issueTwoFactorCode, verifyTwoFactorCode, markSessionVerified, isSessionVerified } from "../lib/two-factor";

const router = Router();

// Naive in-memory rate limiter
const attempts = new Map<string, { count: number; resetAt: number }>();
function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const cur = attempts.get(key);
  if (!cur || cur.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  cur.count += 1;
  if (cur.count > max) return false;
  return true;
}

router.get("/status", (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId || !auth?.sessionId) return res.json({ verified: false });
  return res.json({ verified: isSessionVerified(auth.userId, auth.sessionId) });
});

router.post("/request", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Not signed in" });
  if (!rateLimit(`req:${auth.userId}`, 5, 60 * 1000)) {
    return res.status(429).json({ error: "Too many code requests. Please wait a minute." });
  }
  try {
    // Look up email from our local users table (synced from Clerk on sign-in).
    // Fall back to email in Clerk session claims if available.
    let email: string | null = null;
    let userName: string | null = null;
    const [row] = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, auth.userId)).limit(1);
    if (row) {
      email = row.email ?? null;
      userName = row.name ?? null;
    }
    if (!email) {
      const claims = (auth as any).sessionClaims ?? {};
      email = claims.email ?? claims.primary_email_address ?? null;
    }
    if (!email) {
      req.log?.warn?.({ userId: auth.userId }, "2fa request: no email on file");
      return res.status(400).json({ error: "No email is on file for your account. Please update your profile." });
    }
    await issueTwoFactorCode({ clerkUserId: auth.userId, email, userName });
    return res.json({ success: true, sentTo: email.replace(/(.{2}).*(@.*)/, "$1***$2") });
  } catch (err: any) {
    req.log?.error?.({ err: err?.message ?? String(err), stack: err?.stack }, "2fa request failed");
    return res.status(500).json({ error: err?.message || "Failed to send code" });
  }
});

router.post("/verify", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId || !auth?.sessionId) return res.status(401).json({ error: "Not signed in" });
  if (!rateLimit(`ver:${auth.userId}`, 10, 5 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many attempts. Please request a new code." });
  }
  const code = String(req.body?.code ?? "");
  const ok = await verifyTwoFactorCode({ clerkUserId: auth.userId, code });
  if (!ok) return res.status(400).json({ error: "Invalid or expired code" });
  markSessionVerified(auth.userId, auth.sessionId);
  return res.json({ success: true, message: "Verified" });
});

export default router;
