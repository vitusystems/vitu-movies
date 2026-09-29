import { createHash, randomBytes } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { and, eq, gt, lt } from "drizzle-orm";
import { adminAuthSessionsTable, db } from "@workspace/db";

const TOKEN_TTL_MS = Number(process.env.ADMIN_TOKEN_TTL_HOURS ?? 12) * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function issueAdminToken(): Promise<{ token: string; expiresAt: number }> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  await db.delete(adminAuthSessionsTable).where(lt(adminAuthSessionsTable.expiresAt, new Date()));
  await db.insert(adminAuthSessionsTable).values({
    tokenHash: hashToken(token),
    kind: "admin",
    expiresAt: new Date(expiresAt),
  });
  return { token, expiresAt };
}

export async function revokeAdminToken(token: string | undefined | null): Promise<void> {
  if (!token) return;
  await db.delete(adminAuthSessionsTable).where(and(
    eq(adminAuthSessionsTable.tokenHash, hashToken(token)),
    eq(adminAuthSessionsTable.kind, "admin"),
  ));
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.header("x-admin-token");
  if (!header || header.length > 256) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  try {
    const [session] = await db
      .select({ tokenHash: adminAuthSessionsTable.tokenHash })
      .from(adminAuthSessionsTable)
      .where(and(
        eq(adminAuthSessionsTable.tokenHash, hashToken(header)),
        eq(adminAuthSessionsTable.kind, "admin"),
        gt(adminAuthSessionsTable.expiresAt, new Date()),
      ))
      .limit(1);
    if (!session) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
}
