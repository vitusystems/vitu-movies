import { randomBytes, timingSafeEqual } from "crypto";
import type { Request, Response, NextFunction } from "express";
import { db, subAdminsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

const TOKEN_TTL_MS = Number(process.env.ADMIN_TOKEN_TTL_HOURS ?? 12) * 60 * 60 * 1000;

interface SessionInfo {
  subAdminId: number;
  role: string;
  expiresAt: number;
}

const tokens = new Map<string, SessionInfo>();

function sweep() {
  const now = Date.now();
  for (const [t, s] of tokens) if (s.expiresAt <= now) tokens.delete(t);
}

export function issueSubAdminToken(subAdminId: number, role: string): { token: string; expiresAt: number } {
  sweep();
  const token = randomBytes(32).toString("hex");
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  tokens.set(token, { subAdminId, role, expiresAt });
  return { token, expiresAt };
}

export function revokeSubAdminToken(token: string | undefined | null): void {
  if (!token) return;
  tokens.delete(token);
}

function lookup(provided: string | undefined): SessionInfo | null {
  if (!provided) return null;
  sweep();
  const provBuf = Buffer.from(provided);
  for (const [tok, info] of tokens) {
    const tokBuf = Buffer.from(tok);
    if (tokBuf.length !== provBuf.length) continue;
    if (timingSafeEqual(tokBuf, provBuf)) return info;
  }
  return null;
}

export interface SubAdminAuthedRequest extends Request {
  subAdmin?: { id: number; role: string; displayName: string };
}

export async function requireSubAdmin(req: SubAdminAuthedRequest, res: Response, next: NextFunction) {
  const header = req.header("x-vj-token");
  const info = lookup(header ?? undefined);
  if (!info) return res.status(401).json({ error: "Unauthorized" });
  // Verify the user still exists and is active
  const [row] = await db.select().from(subAdminsTable).where(eq(subAdminsTable.id, info.subAdminId)).limit(1);
  if (!row || !row.isActive) {
    revokeSubAdminToken(header ?? undefined);
    return res.status(401).json({ error: "Account disabled" });
  }
  req.subAdmin = { id: row.id, role: row.role, displayName: row.displayName };
  return next();
}
