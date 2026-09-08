import { Router } from "express";
import { db } from "@workspace/db";
import { subscriptionPlansTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { UpdateSubscriptionPlansBody } from "@workspace/api-zod";
import { requireAdmin } from "../lib/admin-auth";

const router = Router();

const DEFAULT_PLANS = [
  { duration: "4hours", label: "4 Hours Pass", priceUgx: 800, sortOrder: 1 },
  { duration: "1day", label: "1 Day Pass", priceUgx: 1_500, sortOrder: 2 },
  { duration: "3days", label: "3 Days Pass", priceUgx: 3_000, sortOrder: 3 },
  { duration: "1week", label: "1 Week Pass", priceUgx: 5_000, sortOrder: 4 },
  { duration: "3weeks", label: "3 Weeks Pass", priceUgx: 10_000, sortOrder: 5 },
  { duration: "1month", label: "1 Month Pass", priceUgx: 15_000, sortOrder: 6 },
  { duration: "1year", label: "1 Year Pass", priceUgx: 50_000, sortOrder: 7 },
  { duration: "lifetime", label: "Lifetime Access", priceUgx: 110_000, sortOrder: 8 },
];

async function ensureDefaultPlans() {
  await db
    .insert(subscriptionPlansTable)
    .values(DEFAULT_PLANS)
    .onConflictDoNothing({ target: subscriptionPlansTable.duration });
}

router.get("/plans", async (_req, res) => {
  await ensureDefaultPlans();
  const plans = await db.select().from(subscriptionPlansTable).orderBy(subscriptionPlansTable.sortOrder);
  return res.json(plans);
});

router.put("/plans", requireAdmin, async (req, res) => {
  const body = UpdateSubscriptionPlansBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });

  const updated = await Promise.all(
    body.data.plans.map((plan) =>
      db
        .update(subscriptionPlansTable)
        .set({ paymentLink: plan.paymentLink, priceUgx: plan.priceUgx })
        .where(eq(subscriptionPlansTable.id, plan.id))
        .returning()
    )
  );

  return res.json(updated.flat());
});

export default router;
