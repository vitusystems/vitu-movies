import { Router } from "express";
import { db } from "@workspace/db";
import { paymentRequestsTable, usersTable, subscriptionPlansTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { sendPaymentConfirmationEmail, sendSubscriptionApprovedEmail } from "../lib/email";
import { logger } from "../lib/logger";

const router = Router();

router.post("/submit", async (req, res) => {
  const { clerkUserId, userEmail, userName, planId, planLabel, priceUgx, transactionRef, paymentMethod } = req.body;
  if (!clerkUserId || !userEmail || !planId || !transactionRef) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  try {
    const [payment] = await db.insert(paymentRequestsTable).values({
      clerkUserId,
      userEmail,
      userName: userName || "Vitu User",
      planId,
      planLabel: planLabel || "",
      priceUgx: priceUgx || 0,
      transactionRef,
      paymentMethod: paymentMethod || "MTN MoMo",
      status: "pending",
    }).returning();

    await sendPaymentConfirmationEmail({
      to: userEmail,
      userName: userName || "Vitu User",
      planLabel: planLabel || "",
      priceUgx: priceUgx || 0,
      transactionRef,
    });

    return res.status(201).json({ success: true, payment });
  } catch (err) {
    logger.error({ err }, "Failed to submit payment request");
    return res.status(500).json({ error: "Failed to submit payment" });
  }
});

router.get("/", async (req, res) => {
  const adminToken = req.headers["x-admin-token"];
  if (adminToken !== process.env.ADMIN_TOKEN && adminToken !== "vituMadmin::VituM.@26") {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const payments = await db.select().from(paymentRequestsTable).orderBy(desc(paymentRequestsTable.createdAt));
  return res.json(payments);
});

router.patch("/:id/approve", async (req, res) => {
  const adminToken = req.headers["x-admin-token"];
  if (adminToken !== process.env.ADMIN_TOKEN && adminToken !== "vituMadmin::VituM.@26") {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [payment] = await db.select().from(paymentRequestsTable).where(eq(paymentRequestsTable.id, id)).limit(1);
  if (!payment) return res.status(404).json({ error: "Payment not found" });

  const plan = await db.select().from(subscriptionPlansTable).where(eq(subscriptionPlansTable.id, payment.planId)).limit(1);

  const durationDays: Record<string, number> = {
    "1day": 1, "3days": 3, "1week": 7, "2weeks": 14,
    "1month": 30, "3months": 90, "6months": 180, "1year": 365,
  };
  const days = durationDays[plan[0]?.duration ?? ""] ?? 30;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  await db.update(paymentRequestsTable)
    .set({ status: "approved", updatedAt: new Date() })
    .where(eq(paymentRequestsTable.id, id));

  await db.update(usersTable)
    .set({ isSubscribed: true, subscriptionPlan: payment.planLabel, subscriptionExpiresAt: expiresAt })
    .where(eq(usersTable.clerkUserId, payment.clerkUserId));

  await sendSubscriptionApprovedEmail({
    to: payment.userEmail,
    userName: payment.userName,
    planLabel: payment.planLabel,
  });

  return res.json({ success: true });
});

router.patch("/:id/reject", async (req, res) => {
  const adminToken = req.headers["x-admin-token"];
  if (adminToken !== process.env.ADMIN_TOKEN && adminToken !== "vituMadmin::VituM.@26") {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const id = Number(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  await db.update(paymentRequestsTable)
    .set({ status: "rejected", updatedAt: new Date() })
    .where(eq(paymentRequestsTable.id, id));

  return res.json({ success: true });
});

export default router;
