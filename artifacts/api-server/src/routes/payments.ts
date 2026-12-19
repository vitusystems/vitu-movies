import { Router, type Request } from "express";
import { getAuth } from "@clerk/express";
import { randomUUID } from "node:crypto";
import { createNylonPay, verifyWebhookSignature, type WebhookPayload } from "@nile-squad/nylonpay-ts";
import { db } from "@workspace/db";
import { paymentRequestsTable, usersTable, subscriptionPlansTable, developerApiAccessTable } from "@workspace/db";
import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { sendSubscriptionApprovedEmail } from "../lib/email";
import { logger } from "../lib/logger";
import { requireAdmin } from "../lib/admin-auth";
import { getPlanDurationDays, isSubscriptionActive, normalizePlanDuration, subscriptionPeriodStartedAt } from "../lib/subscription-entitlements";
import { sendPushToUser } from "../lib/push-helpers";
import { getDeveloperApiBasePriceUgx, getDeveloperApiPriceUgx } from "../lib/developer-api-pricing";
import { sendWhatsAppPaymentFailureHelp, sendWhatsAppSubscriptionReceipt } from "../lib/whatsapp-receipts";
import adminDisbursementsRouter, { receiveAdminDisbursementWebhook } from "./admin-disbursements";

const router = Router();
const PROVIDER_RECHECK_COOLDOWN_MS = 60_000;
const PAYMENT_CONFIRMATION_TIMEOUT_MS = 2 * 60_000;
const PAYMENT_EXPIRY_SCAN_INTERVAL_MS = 5_000;
const PAYMENT_TIMEOUT_REASON = "Vitu stopped waiting after 2 minutes without payment confirmation. The mobile-money prompt may still complete, so check this status before starting another payment.";
const PAYMENT_WAITING_REASON = "Waiting for Nylon Pay confirmation. Approve the mobile-money prompt on your phone.";
const providerRecheckAt = new Map<string, number>();

function getNylonPay() {
  const apiKey = process.env.NYLONPAY_API_KEY;
  const apiSecret = process.env.NYLONPAY_API_SECRET;
  if (!apiKey || !apiSecret) return null;
  return createNylonPay({ apiKey, apiSecret, onDelayed: "return" });
}

async function activateConfirmedPayment(transactionRef: string, paidAmountUgx: number) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${transactionRef}))`);

    const matches = await tx
      .select()
      .from(paymentRequestsTable)
      .where(eq(paymentRequestsTable.transactionRef, transactionRef))
      .limit(2);
    if (matches.length !== 1) return { outcome: "unmatched" as const };

    const payment = matches[0];
    if (payment.status === "paid" || payment.status === "approved") {
      return { outcome: "already_paid" as const };
    }
    // A delayed, signed provider success must still grant access if Vitu's
    // two-minute local timeout already expired the request.
    if (payment.status !== "pending" && payment.status !== "expired") {
      return { outcome: "not_pending" as const };
    }

    if (payment.productType === "developer_api") {
      if (payment.priceUgx < 1 || paidAmountUgx < payment.priceUgx) {
        return { outcome: "amount_mismatch" as const, payment };
      }
      const [user] = await tx.select().from(usersTable)
        .where(eq(usersTable.clerkUserId, payment.clerkUserId)).limit(1);
      if (!user) return { outcome: "missing_user" as const };
      const [updatedPayment] = await tx.update(paymentRequestsTable)
        .set({ status: "paid", statusReason: null, updatedAt: new Date() })
        .where(and(eq(paymentRequestsTable.id, payment.id), inArray(paymentRequestsTable.status, ["pending", "expired"])))
        .returning({ id: paymentRequestsTable.id });
      if (!updatedPayment) return { outcome: "not_pending" as const };
      const [access] = await tx.select().from(developerApiAccessTable)
        .where(eq(developerApiAccessTable.userId, user.id)).limit(1);
      const base = access?.expiresAt && access.expiresAt > new Date() ? access.expiresAt : new Date();
      const expiresAt = new Date(base.getTime() + 30 * 86_400_000);
      await tx.insert(developerApiAccessTable).values({ userId: user.id, expiresAt, isTrial: false })
        .onConflictDoUpdate({
          target: developerApiAccessTable.userId,
          set: { expiresAt, isTrial: false, updatedAt: new Date() },
        });
      return { outcome: "activated" as const, payment };
    }

    const [plan] = await tx
      .select()
      .from(subscriptionPlansTable)
      .where(eq(subscriptionPlansTable.id, payment.planId))
      .limit(1);
    if (!plan || payment.priceUgx !== plan.priceUgx || paidAmountUgx < payment.priceUgx) {
      return { outcome: "amount_mismatch" as const, payment };
    }

    const duration = normalizePlanDuration(plan.duration);
    const durationDays = getPlanDurationDays(plan.duration);
    if (!duration || durationDays === undefined) return { outcome: "invalid_plan" as const };

    const [user] = await tx
      .select()
      .from(usersTable)
      .where(eq(usersTable.clerkUserId, payment.clerkUserId))
      .limit(1);
    if (!user) return { outcome: "missing_user" as const };

    const activatedAt = new Date();
    let expiresAt: Date | null = null;
    if (duration !== "lifetime") {
      const base = user.subscriptionExpiresAt && user.subscriptionExpiresAt > activatedAt
        ? user.subscriptionExpiresAt.getTime()
        : activatedAt.getTime();
      expiresAt = new Date(base + durationDays * 24 * 60 * 60 * 1000);
    }

    const [updatedPayment] = await tx
      .update(paymentRequestsTable)
      .set({ status: "paid", statusReason: null, updatedAt: new Date() })
      .where(and(
        eq(paymentRequestsTable.id, payment.id),
        inArray(paymentRequestsTable.status, ["pending", "expired"]),
      ))
      .returning({ id: paymentRequestsTable.id });
    if (!updatedPayment) return { outcome: "not_pending" as const };
    await tx
      .update(usersTable)
      .set({
        isSubscribed: true,
        subscriptionPlan: duration,
        subscriptionSource: "purchase",
        subscriptionStartedAt: isSubscriptionActive(user, activatedAt)
          ? subscriptionPeriodStartedAt(user)
          : activatedAt,
        subscriptionExpiresAt: expiresAt,
        subscriptionExpiryNotifiedFor: null,
      })
      .where(eq(usersTable.id, user.id));

    if (duration === "lifetime") {
      const [access] = await tx.select().from(developerApiAccessTable)
        .where(eq(developerApiAccessTable.userId, user.id)).limit(1);
      const accessBase = access?.expiresAt && access.expiresAt > activatedAt ? access.expiresAt : activatedAt;
      const apiExpiresAt = new Date(accessBase.getTime() + 90 * 86_400_000);
      await tx.insert(developerApiAccessTable).values({
        userId: user.id,
        expiresAt: apiExpiresAt,
        isTrial: true,
      }).onConflictDoUpdate({
        target: developerApiAccessTable.userId,
        set: { expiresAt: apiExpiresAt, updatedAt: activatedAt },
      });
    }

    return { outcome: "activated" as const, payment };
  });
}

function cleanReason(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, 500) : fallback;
}

function nylonFailureReason(reason: string | null | undefined, fallback: string): string {
  return cleanReason(reason, fallback);
}

function sendPaymentPush(
  payment: Pick<typeof paymentRequestsTable.$inferSelect, "id" | "clerkUserId" | "planLabel">,
  title: string,
  reason: string,
) {
  void sendPushToUser(payment.clerkUserId, {
    title,
    body: `${payment.planLabel}: ${reason}`,
    url: "/profile",
    tag: `payment-${payment.id}`,
    data: { kind: "payment-status", paymentId: payment.id },
  }).catch((err) => logger.warn({ err, paymentId: payment.id }, "Failed to send payment status push"));
}

async function updatePendingPaymentStatus(
  transactionRef: string,
  status: "failed" | "cancelled" | "expired",
  reason: string,
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${transactionRef}))`);
    const matches = await tx
      .select()
      .from(paymentRequestsTable)
      .where(eq(paymentRequestsTable.transactionRef, transactionRef))
      .limit(2);
    const allowedCurrentStatuses = status === "expired" ? ["pending"] : ["pending", "expired"];
    if (matches.length !== 1 || !allowedCurrentStatuses.includes(matches[0].status)) return null;

    const [updated] = await tx
      .update(paymentRequestsTable)
      .set({ status, statusReason: reason, updatedAt: new Date() })
      .where(and(
        eq(paymentRequestsTable.id, matches[0].id),
        inArray(paymentRequestsTable.status, allowedCurrentStatuses),
      ))
      .returning();
    return updated ?? null;
  });
}

async function updatePendingPaymentReason(transactionRef: string, reason: string) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${transactionRef}))`);
    const matches = await tx
      .select()
      .from(paymentRequestsTable)
      .where(eq(paymentRequestsTable.transactionRef, transactionRef))
      .limit(2);
    if (matches.length !== 1 || !["pending", "expired"].includes(matches[0].status)) return null;

    const [updated] = await tx
      .update(paymentRequestsTable)
      .set({ statusReason: reason, updatedAt: new Date() })
      .where(and(
        eq(paymentRequestsTable.id, matches[0].id),
        inArray(paymentRequestsTable.status, ["pending", "expired"]),
      ))
      .returning();
    return updated ?? null;
  });
}

function paymentDeadline(payment: typeof paymentRequestsTable.$inferSelect): Date {
  return payment.expiresAt ?? new Date(payment.createdAt.getTime() + PAYMENT_CONFIRMATION_TIMEOUT_MS);
}

function isPaymentPastDeadline(payment: typeof paymentRequestsTable.$inferSelect, now = new Date()): boolean {
  return paymentDeadline(payment).getTime() <= now.getTime();
}

async function sendPaymentConfirmation(payment: {
  id: number;
  clerkUserId: string;
  planLabel: string;
  priceUgx: number;
  whatsappPhone: string | null;
  whatsappGroupOptIn: boolean;
  userEmail: string;
  userName: string;
  productType?: string;
}, transactionRef: string) {
  if (payment.productType === "developer_api") {
    await sendPushToUser(payment.clerkUserId, {
      title: "Developer API access active",
      body: "Your Vitu Movies API access is active for 30 days.",
      url: "/developer/api",
      tag: `payment-${payment.id}`,
      data: { kind: "payment-status", paymentId: payment.id },
    }).catch((err) => logger.warn({ err, transactionRef }, "Failed to send API access confirmation push"));
    return;
  }
  const [user] = await db.select({
    subscriptionExpiresAt: usersTable.subscriptionExpiresAt,
    phone: usersTable.phone,
  })
    .from(usersTable)
    .where(eq(usersTable.clerkUserId, payment.clerkUserId))
    .limit(1);
  await Promise.all([
    sendSubscriptionApprovedEmail({
      to: payment.userEmail,
      userName: payment.userName,
      planLabel: payment.planLabel,
    }).catch((err) => logger.error({ err, transactionRef }, "Failed to send webhook approval email")),
    sendPushToUser(payment.clerkUserId, {
      title: "Subscription activated",
      body: `Your ${payment.planLabel} subscription is active now.`,
      url: "/profile",
      tag: `payment-${payment.id}`,
      data: { kind: "payment-status", paymentId: payment.id },
    }).catch((err) => logger.warn({ err, transactionRef }, "Failed to send payment confirmation push")),
    sendWhatsAppSubscriptionReceipt({
      paymentId: payment.id,
      phone: payment.whatsappPhone || user?.phone || null,
      planLabel: payment.planLabel,
      amountUgx: payment.priceUgx,
      transactionRef,
      expiresAt: user?.subscriptionExpiresAt ?? null,
      groupOptIn: payment.whatsappGroupOptIn,
    }),
  ]);
}

async function recheckPendingPayment(
  payment: typeof paymentRequestsTable.$inferSelect,
  force = false,
): Promise<"activated" | "failed" | "cancelled" | "pending" | "unavailable"> {
  const now = Date.now();
  const lastCheck = providerRecheckAt.get(payment.transactionRef);
  if (!force && lastCheck && now - lastCheck < PROVIDER_RECHECK_COOLDOWN_MS) return "pending";
  providerRecheckAt.set(payment.transactionRef, now);
  if (providerRecheckAt.size > 2_000) {
    for (const [reference, checkedAt] of providerRecheckAt) {
      if (now - checkedAt > 10 * PROVIDER_RECHECK_COOLDOWN_MS) providerRecheckAt.delete(reference);
    }
  }

  const nylonPay = getNylonPay();
  if (!nylonPay || payment.paymentMethod !== "Nylon Pay mobile money") return "unavailable";

  try {
    const result = await nylonPay.getStatus({ reference: payment.transactionRef });
    if (!result.isOk) return "unavailable";
    const transaction = result.value;
    const status = transaction.status;
    if (status === "failed") {
      const updated = await updatePendingPaymentStatus(
        payment.transactionRef,
        "failed",
        nylonFailureReason(transaction.failureReason, "Nylon Pay reported that the payment failed. Check your mobile-money balance and try again."),
      );
      if (updated) {
        sendPaymentPush(updated, "Payment failed", updated.statusReason ?? "Please try the payment again.");
        void sendWhatsAppPaymentFailureHelp({
          paymentId: updated.id,
          phone: payment.whatsappPhone,
          clerkUserId: payment.clerkUserId,
        });
      }
      return updated ? "failed" : "pending";
    }
    if (status === "cancelled") {
      const updated = await updatePendingPaymentStatus(
        payment.transactionRef,
        "cancelled",
        nylonFailureReason(transaction.failureReason, "Nylon Pay cancelled the payment request."),
      );
      if (updated) sendPaymentPush(updated, "Payment cancelled", updated.statusReason ?? "Start a new payment when you are ready.");
      return updated ? "cancelled" : "pending";
    }

    const paidAmount = transaction.amount;
    if (
      status !== "successful"
      || transaction.currency?.toUpperCase() !== "UGX"
      || !Number.isSafeInteger(paidAmount)
      || paidAmount < payment.priceUgx
    ) return "pending";

    const activation = await activateConfirmedPayment(payment.transactionRef, paidAmount);
    if (activation.outcome === "activated") {
      await sendPaymentConfirmation(activation.payment, payment.transactionRef);
      logger.info({ transactionRef: payment.transactionRef }, "Activated subscription after Nylon Pay status recheck");
      return "activated";
    }
    return "pending";
  } catch (err) {
    logger.warn({ err, transactionRef: payment.transactionRef }, "Could not recheck pending Nylon Pay payment");
    return "unavailable";
  }
}

export async function expirePaymentIfOverdue(
  payment: typeof paymentRequestsTable.$inferSelect,
): Promise<boolean> {
  if (payment.status !== "pending" || !isPaymentPastDeadline(payment)) return false;
  const providerState = await recheckPendingPayment(payment, true);
  if (providerState !== "pending" && providerState !== "unavailable") return false;
  const updated = await updatePendingPaymentStatus(
    payment.transactionRef,
    "expired",
    PAYMENT_TIMEOUT_REASON,
  );
  if (updated) {
    sendPaymentPush(updated, "Payment request expired", PAYMENT_TIMEOUT_REASON);
  }
  return Boolean(updated);
}

let expiryScanRunning = false;

export async function expireOverduePaymentRequests(): Promise<void> {
  if (expiryScanRunning) return;
  expiryScanRunning = true;
  try {
    const now = new Date();
    const createdBefore = new Date(now.getTime() - PAYMENT_CONFIRMATION_TIMEOUT_MS);
    const overdue = await db
      .select()
      .from(paymentRequestsTable)
      .where(and(
        eq(paymentRequestsTable.status, "pending"),
        or(
          lte(paymentRequestsTable.expiresAt, now),
          and(isNull(paymentRequestsTable.expiresAt), lte(paymentRequestsTable.createdAt, createdBefore)),
        ),
      ))
      .orderBy(paymentRequestsTable.createdAt)
      .limit(25);

    for (const payment of overdue) {
      await expirePaymentIfOverdue(payment);
    }
  } finally {
    expiryScanRunning = false;
  }
}

let expirySchedulerStarted = false;

export function startPaymentExpiryScheduler(): void {
  if (expirySchedulerStarted) return;
  expirySchedulerStarted = true;
  const scan = () => {
    void expireOverduePaymentRequests().catch((err) => {
      logger.error({ err }, "Failed to expire overdue payment requests");
    });
  };
  scan();
  const interval = setInterval(scan, PAYMENT_EXPIRY_SCAN_INTERVAL_MS);
  interval.unref();
}

let subscriptionExpirySchedulerStarted = false;
export function startSubscriptionExpiryScheduler(): void {
  if (subscriptionExpirySchedulerStarted) return;
  subscriptionExpirySchedulerStarted = true;
  const scan = async () => {
    const now = new Date();
    const reminderDeadline = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const expiringUsers = await db.select({
      id: usersTable.id,
      clerkUserId: usersTable.clerkUserId,
      expiresAt: usersTable.subscriptionExpiresAt,
      plan: usersTable.subscriptionPlan,
    }).from(usersTable).where(and(
      eq(usersTable.isSubscribed, true),
      gte(usersTable.subscriptionExpiresAt, now),
      lte(usersTable.subscriptionExpiresAt, reminderDeadline),
      isNull(usersTable.subscriptionExpiryNotifiedFor),
    )).limit(100);
    for (const user of expiringUsers) {
      if (!user.expiresAt || !user.clerkUserId) continue;
      const [claimed] = await db.update(usersTable)
        .set({ subscriptionExpiryNotifiedFor: user.expiresAt })
        .where(and(
          eq(usersTable.id, user.id),
          eq(usersTable.subscriptionExpiresAt, user.expiresAt),
          isNull(usersTable.subscriptionExpiryNotifiedFor),
        )).returning({ id: usersTable.id });
      if (!claimed) continue;
      void sendPushToUser(user.clerkUserId, {
        title: "Your Vitu subscription is about to expire",
        body: `Your ${user.plan ?? "subscription"} access expires within 24 hours. Renew to keep watching.`,
        url: "/subscribe",
        tag: `subscription-expiry-${user.id}`,
      }).catch((err) => logger.warn({ err, userId: user.id }, "Failed to send subscription expiry reminder"));
    }
  };
  const run = () => void scan().catch((err) => logger.error({ err }, "Subscription expiry scan failed"));
  run();
  const interval = setInterval(run, 30 * 60 * 1000);
  interval.unref();
}

function normalizeUgandaPhone(phone: string | null): string | null {
  if (!phone) return null;
  const compact = phone.replace(/[\s()-]/g, "");
  const normalized = compact.startsWith("+256")
    ? compact
    : compact.startsWith("256")
      ? `+${compact}`
      : compact.startsWith("0")
        ? `+256${compact.slice(1)}`
        : `+256${compact}`;
  return /^\+256\d{9}$/.test(normalized) ? normalized : null;
}

function verifyNylonWebhook(req: Request & { rawBody?: Buffer }): boolean {
  const secret = process.env.NYLONPAY_WEBHOOK_SECRET;
  const signature = req.get("x-nylon-signature") ?? "";
  const rawBody = req.rawBody;
  if (!secret || !rawBody || !signature) return false;
  return verifyWebhookSignature({ payload: rawBody, signature, secret });
}

router.post("/nylon/developer-api-checkout", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });
  const nylonPay = getNylonPay();
  if (!nylonPay) return res.status(503).json({ error: "Payments are temporarily unavailable" });
  const [user] = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, auth.userId)).limit(1);
  const phone = normalizeUgandaPhone(user?.phone ?? null);
  if (!user?.email || !phone) {
    return res.status(400).json({ error: "Add your email and a valid Uganda mobile-money number to your profile before paying" });
  }
  const [access] = await db.select({ customPriceUgx: developerApiAccessTable.customPriceUgx })
    .from(developerApiAccessTable).where(eq(developerApiAccessTable.userId, user.id)).limit(1);
  const priceUgx = getDeveloperApiPriceUgx(access?.customPriceUgx, await getDeveloperApiBasePriceUgx());
  const transactionRef = randomUUID();
  const expiresAt = new Date(Date.now() + PAYMENT_CONFIRMATION_TIMEOUT_MS);
  const [payment] = await db.insert(paymentRequestsTable).values({
    clerkUserId: auth.userId, userEmail: user.email, userName: user.name || "Vitu Developer",
    planId: 0, planLabel: "Developer API monthly access", productType: "developer_api",
    priceUgx, transactionRef, paymentMethod: "Nylon Pay mobile money", status: "pending",
    expiresAt, statusReason: PAYMENT_WAITING_REASON,
  }).returning();
  try {
    const checkout = await nylonPay.collectPayment({
      amount: priceUgx,
      currency: "UGX",
      customer: { name: user.name || "Vitu Developer", phoneNumber: phone, email: user.email },
      description: "Vitu Movies Developer API - Monthly access",
      method: "mobileMoney",
      reference: transactionRef,
      metadata: { vituPaymentRequestId: String(payment.id), productType: "developer_api" },
    });
    if (checkout.status === "failed" || checkout.status === "cancelled") {
      const reason = `Nylon Pay ${checkout.status} the payment request.`;
      await updatePendingPaymentStatus(transactionRef, checkout.status, reason);
      return res.status(502).json({ error: reason });
    }
    return res.status(201).json({
      success: true,
      reference: transactionRef,
      expiresAt: expiresAt.toISOString(),
      message: "Approve the Nylon Pay mobile-money prompt on your phone.",
    });
  } catch (err) {
    const reason = "Nylon Pay did not confirm that the payment started. Check payment history before trying again.";
    await updatePendingPaymentReason(transactionRef, reason);
    logger.error({ err, paymentId: payment.id }, "Nylon Pay developer API collection request failed");
    return res.status(502).json({ error: reason });
  }
});

router.post("/nylon/checkout", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });

  const planId = Number(req.body?.planId);
  if (!Number.isSafeInteger(planId) || planId <= 0) {
    return res.status(400).json({ error: "Invalid plan" });
  }
  const nylonPay = getNylonPay();
  if (!nylonPay) return res.status(503).json({ error: "Payments are temporarily unavailable" });

  const [[user], [plan]] = await Promise.all([
    db.select().from(usersTable).where(eq(usersTable.clerkUserId, auth.userId)).limit(1),
    db.select().from(subscriptionPlansTable).where(eq(subscriptionPlansTable.id, planId)).limit(1),
  ]);
  if (!user) return res.status(404).json({ error: "User not found" });
  if (!user.email) return res.status(400).json({ error: "Add an email address to your profile first" });
  const phone = normalizeUgandaPhone(user.phone);
  if (!phone) {
    return res.status(400).json({ error: "Add a valid Uganda mobile-money number to your profile first" });
  }
  if (!plan) return res.status(404).json({ error: "Plan not found" });
  const whatsappGroupOptIn = typeof req.body?.whatsappGroupOptIn === "boolean"
    ? req.body.whatsappGroupOptIn
    : false;

  const transactionRef = randomUUID();
  const expiresAt = new Date(Date.now() + PAYMENT_CONFIRMATION_TIMEOUT_MS);
  const [payment] = await db
    .insert(paymentRequestsTable)
    .values({
      clerkUserId: auth.userId,
      userEmail: user.email,
      userName: user.name || "Vitu User",
      planId: plan.id,
      planLabel: plan.label,
      priceUgx: plan.priceUgx,
      transactionRef,
      paymentMethod: "Nylon Pay mobile money",
      status: "pending",
      whatsappPhone: phone,
      whatsappGroupOptIn,
      statusReason: PAYMENT_WAITING_REASON,
      expiresAt,
    })
    .returning();

  try {
    const checkout = await nylonPay.collectPayment({
      amount: plan.priceUgx,
      currency: "UGX",
      customer: { name: user.name || "Vitu User", phoneNumber: phone, email: user.email },
      description: `Vitu Movies - ${plan.label}`,
      method: "mobileMoney",
      reference: transactionRef,
      metadata: { vituPaymentRequestId: String(payment.id), vituUserId: String(user.id), vituPlanId: String(plan.id) },
    });
    if (checkout.status === "failed" || checkout.status === "cancelled") {
      const reason = `Nylon Pay ${checkout.status} the payment request.`;
      const updated = await updatePendingPaymentStatus(transactionRef, checkout.status, reason);
      if (updated) {
        sendPaymentPush(updated, checkout.status === "cancelled" ? "Payment cancelled" : "Payment failed", reason);
        if (checkout.status === "failed") {
          void sendWhatsAppPaymentFailureHelp({
            paymentId: updated.id,
            phone: payment.whatsappPhone,
            clerkUserId: payment.clerkUserId,
          });
        }
      }
      return res.status(502).json({ error: reason });
    }

    const statusReason = PAYMENT_WAITING_REASON;
    const timeoutNotice = "Vitu will mark this request expired after 2 minutes without confirmation. Check payment history before starting another payment.";
    const message = `Approve the Nylon Pay mobile-money prompt on your phone. ${timeoutNotice}`;
    sendPaymentPush(payment, "Payment awaiting confirmation", `${statusReason} ${timeoutNotice}`);
    return res.status(201).json({
      success: true,
      reference: transactionRef,
      status: checkout.status,
      statusReason,
      expiresAt: expiresAt.toISOString(),
      redirectUrl: null,
      message,
    });
  } catch (err) {
    const reason = "Nylon Pay did not confirm that the payment started. Check payment history before trying again.";
    await updatePendingPaymentReason(transactionRef, reason);
    logger.error({ err, paymentId: payment.id }, "Nylon Pay collection request failed");
    return res.status(502).json({ error: reason });
  }
});

router.post("/nylon/webhook", async (req, res) => {
  if (!process.env.NYLONPAY_WEBHOOK_SECRET) {
    logger.error("NYLONPAY_WEBHOOK_SECRET is not configured");
    return res.status(503).json({ error: "Webhook is not configured" });
  }
  if (!verifyNylonWebhook(req)) {
    req.log.warn("Rejected Nylon Pay callback with an invalid signature");
    return res.status(401).json({ error: "Invalid webhook signature" });
  }

  const body = req.body as WebhookPayload;
  const transaction = body?.payload;
  const transactionRef = transaction?.reference?.trim();
  if (transactionRef && transaction?.type === "payout") {
    try {
      await receiveAdminDisbursementWebhook(transactionRef);
      return res.json({ success: true });
    } catch (err) {
      logger.error({ transactionRef, err }, "Failed to reconcile Nylon Pay payout callback");
      return res.status(500).json({ error: "Failed to process payout webhook" });
    }
  }
  if (!transactionRef || (
    transaction.type !== null
    && transaction.type !== "collection"
    && transaction.legacyType !== "charge"
  )) return res.status(400).json({ error: "Invalid payment webhook payload" });

  if (body.event === "transaction.failed" || body.event === "transaction.cancelled") {
    const status = body.event === "transaction.cancelled" ? "cancelled" : "failed";
    const reason = nylonFailureReason(
      transaction.failureReason,
      status === "cancelled" ? "Nylon Pay cancelled the payment request." : "Nylon Pay reported that the payment failed.",
    );
    try {
      const updated = await updatePendingPaymentStatus(transactionRef, status, reason);
      if (updated) {
        sendPaymentPush(updated, status === "cancelled" ? "Payment cancelled" : "Payment failed", reason);
        if (status === "failed") {
          void sendWhatsAppPaymentFailureHelp({
            paymentId: updated.id,
            phone: updated.whatsappPhone,
            clerkUserId: updated.clerkUserId,
          });
        }
      }
      return res.json({ success: true, ignored: !updated });
    } catch (err) {
      logger.error({ err, transactionRef }, "Failed to process Nylon Pay failure callback");
      return res.status(500).json({ error: "Failed to process webhook" });
    }
  }

  if (body.event !== "transaction.successful") {
    return res.json({ success: true, ignored: true });
  }

  let currency = transaction.currency?.toUpperCase() ?? "";
  let paidAmount = Number(transaction.amount);
  if (transaction.amount === null || !currency) {
    const nylonPay = getNylonPay();
    if (nylonPay) {
      const status = await nylonPay.getStatus({ reference: transactionRef });
      if (status.isOk && status.value.status === "successful") {
        currency = status.value.currency.toUpperCase();
        paidAmount = status.value.amount;
      }
    }
  }
  if (!transactionRef || currency !== "UGX" || !Number.isSafeInteger(paidAmount) || paidAmount <= 0) {
    return res.status(400).json({ error: "Invalid completed transaction payload" });
  }

  try {
    const result = await activateConfirmedPayment(transactionRef, paidAmount);

    if (result.outcome === "unmatched") {
      logger.warn({ transactionRef }, "Nylon Pay webhook did not match exactly one payment request");
      return res.status(202).json({ success: true, pendingMatch: true });
    }
    if (result.outcome === "amount_mismatch") {
      const reason = "The amount confirmed by Nylon Pay does not match the selected plan. Your payment is awaiting review.";
      const updated = await updatePendingPaymentReason(transactionRef, reason);
      if (updated) sendPaymentPush(updated, "Payment needs review", reason);
      logger.warn(
        { transactionRef, paidAmount, requestedAmount: result.payment.priceUgx },
        "Nylon Pay webhook amount was below the requested plan price or the stored plan price changed",
      );
      return res.status(202).json({ success: true, pendingReview: true });
    }
    if (result.outcome !== "activated") {
      return res.json({ success: true, ignored: true });
    }

    await sendPaymentConfirmation(result.payment, transactionRef);

    return res.json({ success: true });
  } catch (err) {
    logger.error({ err, transactionRef }, "Failed to process Nylon Pay webhook");
    return res.status(500).json({ error: "Failed to process webhook" });
  }
});

router.use("/disbursements", adminDisbursementsRouter);

router.get("/mine", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });

  const pendingPayments = await db
    .select()
    .from(paymentRequestsTable)
    .where(and(
      eq(paymentRequestsTable.clerkUserId, auth.userId),
      eq(paymentRequestsTable.status, "pending"),
    ))
    .orderBy(desc(paymentRequestsTable.createdAt))
    .limit(10);
  const recentExpiredPayments = await db
    .select()
    .from(paymentRequestsTable)
    .where(and(
      eq(paymentRequestsTable.clerkUserId, auth.userId),
      eq(paymentRequestsTable.status, "expired"),
      gte(paymentRequestsTable.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)),
    ))
    .orderBy(desc(paymentRequestsTable.createdAt))
    .limit(10);
  const forceProviderRefresh = req.query.refresh === "true";
  await Promise.all(pendingPayments.map(async (payment) => {
    const deadlinePassed = isPaymentPastDeadline(payment);
    if (deadlinePassed) await expirePaymentIfOverdue(payment);
    else await recheckPendingPayment(payment, forceProviderRefresh);
  }));
  await Promise.all(recentExpiredPayments.map((payment) => recheckPendingPayment(payment, forceProviderRefresh)));

  const payments = await db
    .select()
    .from(paymentRequestsTable)
    .where(eq(paymentRequestsTable.clerkUserId, auth.userId))
    .orderBy(desc(paymentRequestsTable.createdAt));
  return res.json(payments);
});

router.get("/", requireAdmin, async (_req, res) => {
  const [payments, users] = await Promise.all([
    db.select().from(paymentRequestsTable).orderBy(desc(paymentRequestsTable.createdAt)),
    db.select({
      clerkUserId: usersTable.clerkUserId,
      subscriptionPlan: usersTable.subscriptionPlan,
      subscriptionExpiresAt: usersTable.subscriptionExpiresAt,
    }).from(usersTable),
  ]);
  const userAccess = new Map(users.map((user) => [user.clerkUserId, user]));
  return res.json(payments.map((payment) => {
    const access = userAccess.get(payment.clerkUserId);
    return {
      ...payment,
      subscriptionPlan: access?.subscriptionPlan ?? null,
      subscriptionExpiresAt: access?.subscriptionExpiresAt?.toISOString() ?? null,
    };
  }));
});

router.get("/analytics", requireAdmin, async (req, res) => {
  const range = String(req.query.range ?? "month");
  if (!["week", "month", "quarter", "year"].includes(range)) {
    return res.status(400).json({ error: "range must be week|month|quarter|year" });
  }
  const now = new Date();
  const since = new Date(now);
  since.setUTCHours(0, 0, 0, 0);
  let granularity = "day";
  if (range === "week") since.setUTCDate(since.getUTCDate() - 6);
  if (range === "month") since.setUTCDate(since.getUTCDate() - 29);
  if (range === "quarter") since.setUTCDate(since.getUTCDate() - 89);
  if (range === "year") {
    since.setUTCMonth(since.getUTCMonth() - 11, 1);
    since.setUTCHours(0, 0, 0, 0);
    granularity = "month";
  }

  const successful = inArray(paymentRequestsTable.status, ["paid", "approved"]);
  const granularitySql = granularity === "month" ? sql.raw("'month'") : sql.raw("'day'");
  const bucket = sql<string>`to_char(date_trunc(${granularitySql}, ${paymentRequestsTable.createdAt}), 'YYYY-MM-DD')`;
  const [summaryRows, trendRows, planRows] = await Promise.all([
    db.select({
      status: paymentRequestsTable.status,
      count: sql<number>`count(*)`,
      totalUgx: sql<number>`coalesce(sum(${paymentRequestsTable.priceUgx}), 0)`,
    }).from(paymentRequestsTable).groupBy(paymentRequestsTable.status),
    db.select({
      bucket,
      totalUgx: sql<number>`coalesce(sum(${paymentRequestsTable.priceUgx}), 0)`,
      count: sql<number>`count(*)`,
    }).from(paymentRequestsTable)
      .where(and(successful, gte(paymentRequestsTable.createdAt, since)))
      .groupBy(bucket)
      .orderBy(bucket),
    db.select({
      planLabel: paymentRequestsTable.planLabel,
      totalUgx: sql<number>`coalesce(sum(${paymentRequestsTable.priceUgx}), 0)`,
      count: sql<number>`count(*)`,
    }).from(paymentRequestsTable)
      .where(successful)
      .groupBy(paymentRequestsTable.planLabel)
      .orderBy(sql`sum(${paymentRequestsTable.priceUgx}) desc`),
  ]);

  const statusSummary = new Map(summaryRows.map((row) => [row.status, {
    count: Number(row.count ?? 0),
    totalUgx: Number(row.totalUgx ?? 0),
  }]));
  const paid = statusSummary.get("paid") ?? { count: 0, totalUgx: 0 };
  const legacyApproved = statusSummary.get("approved") ?? { count: 0, totalUgx: 0 };
  const pending = statusSummary.get("pending") ?? { count: 0, totalUgx: 0 };
  const failed = statusSummary.get("failed") ?? { count: 0, totalUgx: 0 };
  const rejected = statusSummary.get("rejected") ?? { count: 0, totalUgx: 0 };
  const cancelled = statusSummary.get("cancelled") ?? { count: 0, totalUgx: 0 };
  const expired = statusSummary.get("expired") ?? { count: 0, totalUgx: 0 };
  const trendByDate = new Map(trendRows.map((row) => [row.bucket, {
    amountUgx: Number(row.totalUgx ?? 0),
    paymentCount: Number(row.count ?? 0),
  }]));
  const trend: { date: string; amountUgx: number; paymentCount: number }[] = [];
  const cursor = new Date(since);
  while (cursor <= now) {
    const date = cursor.toISOString().slice(0, 10);
    const value = trendByDate.get(date);
    trend.push({
      date,
      amountUgx: value?.amountUgx ?? 0,
      paymentCount: value?.paymentCount ?? 0,
    });
    if (granularity === "month") cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return res.json({
    range,
    summary: {
      paidCount: paid.count + legacyApproved.count,
      paidAmountUgx: paid.totalUgx + legacyApproved.totalUgx,
      pendingCount: pending.count,
      pendingAmountUgx: pending.totalUgx,
      failedCount: failed.count + rejected.count + cancelled.count + expired.count,
      failedAmountUgx: failed.totalUgx + rejected.totalUgx + cancelled.totalUgx + expired.totalUgx,
    },
    trend,
    byPlan: planRows.map((row) => ({
      planLabel: row.planLabel,
      amountUgx: Number(row.totalUgx ?? 0),
      paymentCount: Number(row.count ?? 0),
    })),
  });
});

export default router;
