import { Router } from "express";
import { db } from "@workspace/db";
import { subscriptionPlansTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { UpdateSubscriptionPlansBody } from "@workspace/api-zod";

const router = Router();

router.get("/plans", async (_req, res) => {
  const plans = await db.select().from(subscriptionPlansTable).orderBy(subscriptionPlansTable.sortOrder);
  return res.json(plans);
});

router.put("/plans", async (req, res) => {
  const body = UpdateSubscriptionPlansBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid body" });

  const updated = await Promise.all(
    body.data.plans.map((plan) =>
      db
        .update(subscriptionPlansTable)
        .set({ paymentLink: plan.paymentLink })
        .where(eq(subscriptionPlansTable.id, plan.id))
        .returning()
    )
  );

  return res.json(updated.flat());
});

export default router;
