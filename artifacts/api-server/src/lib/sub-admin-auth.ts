import { createHash, randomBytes } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { db, adminAuthSessionsTable, subAdminsTable } from "@workspace/db";
import { and, eq, gt, lt } from "drizzle-orm";

const TOKEN_TTL_MS = Number(process.env.ADMIN_TOKEN_TTL_HOURS ?? 12) * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function issueSubAdminToken(subAdminId: number): Promise<{ token: string; expiresAt: number }> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  await db.delete(adminAuthSessionsTable).where(lt(adminAuthSessionsTable.expiresAt, new Date()));
  await db.insert(adminAuthSessionsTable).values({
    tokenHash: hashToken(token),
    kind: "vj",
    subAdminId,
    expiresAt: new Date(expiresAt),
  });
  return { token, expiresAt };
}

export async function revokeSubAdminToken(token: string | undefined | null): Promise<void> {
  if (!token) return;
  await db.delete(adminAuthSessionsTable).where(and(
    eq(adminAuthSessionsTable.tokenHash, hashToken(token)),
    eq(adminAuthSessionsTable.kind, "vj"),
  ));
}

export interface SubAdminAuthedRequest extends Request {
  subAdmin?: { id: number; role: string; displayName: string };
}

export async function requireSubAdmin(req: SubAdminAuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.header("x-vj-token");
  if (!header || header.length > 256) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  try {
    const [session] = await db
      .select({ subAdminId: adminAuthSessionsTable.subAdminId })
      .from(adminAuthSessionsTable)
      .where(and(
        eq(adminAuthSessionsTable.tokenHash, hashToken(header)),
        eq(adminAuthSessionsTable.kind, "vj"),
        gt(adminAuthSessionsTable.expiresAt, new Date()),
      ))
      .limit(1);
    if (session?.subAdminId == null) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const [row] = await db
      .select()
      .from(subAdminsTable)
      .where(eq(subAdminsTable.id, session.subAdminId))
      .limit(1);
    if (!row || !row.isActive) {
      await revokeSubAdminToken(header);
      res.status(401).json({ error: "Account disabled" });
      return;
    }
    req.subAdmin = { id: row.id, role: row.role, displayName: row.displayName };
    next();
  } catch (error) {
    next(error);
  }
}
