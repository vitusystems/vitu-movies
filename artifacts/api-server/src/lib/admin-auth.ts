import { randomBytes, timingSafeEqual } from "crypto";
import type { Request, Response, NextFunction } from "express";

// In-memory session store for admin tokens. Each successful login mints
// a fresh, unguessable token with a TTL. Tokens are revoked on logout
// or when they expire. The store resets on server restart, which is fine —
// the admin will simply need to log in again.
const TOKEN_TTL_MS = Number(process.env.ADMIN_TOKEN_TTL_HOURS ?? 12) * 60 * 60 * 1000;

const tokens = new Map<string, number>(); // token -> expiresAtMs

function sweep() {
  const now = Date.now();
  for (const [token, exp] of tokens) {
    if (exp <= now) tokens.delete(token);
  }
}

export function issueAdminToken(): { token: string; expiresAt: number } {
  sweep();
  const token = randomBytes(32).toString("hex");
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  tokens.set(token, expiresAt);
  return { token, expiresAt };
}

export function revokeAdminToken(token: string | undefined | null): void {
  if (!token) return;
  tokens.delete(token);
}

function isValidToken(provided: string | undefined): boolean {
  if (!provided) return false;
  sweep();
  // Constant-time comparison against every active token to avoid leaking
  // information through string-comparison timing.
  let match = false;
  const provBuf = Buffer.from(provided);
  for (const [token, exp] of tokens) {
    if (exp <= Date.now()) continue;
    const tokBuf = Buffer.from(token);
    if (tokBuf.length !== provBuf.length) continue;
    if (timingSafeEqual(tokBuf, provBuf)) match = true;
  }
  return match;
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const header = req.header("x-admin-token");
  if (!isValidToken(header ?? undefined)) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  return next();
}
