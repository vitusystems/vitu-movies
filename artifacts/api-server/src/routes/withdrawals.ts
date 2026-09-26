import { Router } from "express";
import { db, withdrawalsTable, subAdminsTable } from "@workspace/db";
import { and, eq, gte, sql, desc } from "drizzle-orm";
import { requireAdmin } from "../lib/admin-auth";
import { requireSubAdmin, type SubAdminAuthedRequest } from "../lib/sub-admin-auth";
import { getVjWatchStats } from "../lib/vj-earnings";

const router = Router();

const MIN_WITHDRAW_UGX = 5000;

function format(w: typeof withdrawalsTable.$inferSelect) {
  return {
    id: w.id,
    subAdminId: w.subAdminId,
    amountUgx: w.amountUgx,
    mobileMoneyNumber: w.mobileMoneyNumber,
    status: w.status,
    notes: w.notes ?? null,
    requestedAt: w.requestedAt.toISOString(),
    processedAt: w.processedAt ? w.processedAt.toISOString() : null,
  };
}

// ---- VJ: list own ----
router.get("/me", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const rows = await db
    .select()
    .from(withdrawalsTable)
    .where(eq(withdrawalsTable.subAdminId, req.subAdmin!.id))
    .orderBy(desc(withdrawalsTable.requestedAt));
  return res.json(rows.map(format));
});

// ---- VJ: request a withdrawal ----
router.post("/", requireSubAdmin, async (req: SubAdminAuthedRequest, res) => {
  const subAdminId = req.subAdmin!.id;
  const amountUgx = Math.floor(Number(req.body?.amountUgx ?? 0));
  const mobileMoneyNumber = String(req.body?.mobileMoneyNumber ?? "").trim();

  if (!Number.isFinite(amountUgx) || amountUgx < MIN_WITHDRAW_UGX) {
    return res.status(400).json({ error: `Minimum withdrawal is UGX ${MIN_WITHDRAW_UGX.toLocaleString()}` });
  }
  if (!mobileMoneyNumber) return res.status(400).json({ error: "Mobile money number required" });

  // Verify available balance
  const watchStats = await getVjWatchStats(subAdminId);
  const [subAdmin] = await db
    .select({ earningsCutoverAt: subAdminsTable.earningsCutoverAt })
    .from(subAdminsTable)
    .where(eq(subAdminsTable.id, subAdminId))
    .limit(1);
  const [withdrawAgg] = await db
    .select({
      paid: sql<number>`coalesce(sum(case when ${withdrawalsTable.status} = 'paid' then ${withdrawalsTable.amountUgx} else 0 end), 0)`,
      pending: sql<number>`coalesce(sum(case when ${withdrawalsTable.status} in ('pending','approved') then ${withdrawalsTable.amountUgx} else 0 end), 0)`,
    })
    .from(withdrawalsTable)
    .where(and(
      eq(withdrawalsTable.subAdminId, subAdminId),
      gte(withdrawalsTable.requestedAt, subAdmin?.earningsCutoverAt ?? new Date()),
    ));

  const gross = watchStats.earningsUgx;
  const available = gross - Number(withdrawAgg?.paid ?? 0) - Number(withdrawAgg?.pending ?? 0);
  if (amountUgx > available) {
    return res.status(400).json({ error: `Insufficient balance. Available: UGX ${available.toLocaleString()}` });
  }

  const [row] = await db.insert(withdrawalsTable).values({
    subAdminId,
    amountUgx,
    mobileMoneyNumber,
    status: "pending",
  }).returning();

  // Persist preferred number on profile for next time
  await db.update(subAdminsTable).set({ mobileMoneyNumber }).where(eq(subAdminsTable.id, subAdminId));

  return res.status(201).json(format(row));
});

// ---- Admin: list all withdrawals ----
router.get("/", requireAdmin, async (_req, res) => {
  const rows = await db
    .select({
      w: withdrawalsTable,
      vjUsername: subAdminsTable.username,
      vjDisplayName: subAdminsTable.displayName,
      vjPhone: subAdminsTable.phone,
    })
    .from(withdrawalsTable)
    .leftJoin(subAdminsTable, eq(subAdminsTable.id, withdrawalsTable.subAdminId))
    .orderBy(desc(withdrawalsTable.requestedAt));
  return res.json(rows.map((r) => ({
    ...format(r.w),
    vjUsername: r.vjUsername,
    vjDisplayName: r.vjDisplayName,
    vjPhone: r.vjPhone ?? null,
  })));
});

// ---- Admin: update status ----
router.put("/:id", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  const status = String(req.body?.status ?? "");
  const notes = req.body?.notes ? String(req.body.notes) : null;
  if (!["pending", "approved", "rejected", "paid"].includes(status)) {
    return res.status(400).json({ error: "Invalid status" });
  }
  const updates: Record<string, unknown> = { status, notes };
  if (status === "paid" || status === "rejected") updates.processedAt = new Date();
  await db.update(withdrawalsTable).set(updates).where(eq(withdrawalsTable.id, id));
  const [row] = await db.select().from(withdrawalsTable).where(eq(withdrawalsTable.id, id)).limit(1);
  if (!row) return res.status(404).json({ error: "Not found" });
  return res.json(format(row));
});

export default router;
