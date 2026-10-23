import { Router, type Request } from "express";
import { getAuth } from "@clerk/express";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { db } from "@workspace/db";
import { paymentRequestsTable, usersTable, subscriptionPlansTable, developerApiAccessTable } from "@workspace/db";
import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { sendSubscriptionApprovedEmail } from "../lib/email";
import { logger } from "../lib/logger";
import { requireAdmin } from "../lib/admin-auth";
import { getPlanDurationDays, isSubscriptionActive, normalizePlanDuration, subscriptionPeriodStartedAt } from "../lib/subscription-entitlements";
import { sendPushToUser } from "../lib/push-helpers";

const router = Router();
const MARZPAY_SIGNATURE_MAX_AGE_SECONDS = 5 * 60;
const PROVIDER_RECHECK_COOLDOWN_MS = 60_000;
const PAYMENT_CONFIRMATION_TIMEOUT_MS = 2 * 60_000;
const PAYMENT_EXPIRY_SCAN_INTERVAL_MS = 5_000;
const PAYMENT_TIMEOUT_REASON = "Vitu stopped waiting after 2 minutes without MarzPay confirmation. The mobile-money prompt may still complete, so check this status before starting another payment.";
const PAYMENT_WAITING_REASON = "Waiting for MarzPay confirmation. Approve the mobile-money prompt on your phone.";
const providerRecheckAt = new Map<string, number>();

interface MarzPayWebhookBody {
  event_type?: string;
  message?: string;
  error?: string;
  transaction?: {
    uuid?: string;
    reference?: string;
    status?: string;
    reason?: string;
    failure_reason?: string;
    error_message?: string;
    message?: string;
    amount?: {
      raw?: number | string;
      currency?: string;
    };
  };
}

interface MarzPayCollectionResponse {
  status?: string;
  success?: boolean;
  message?: string;
  data?: {
    transaction?: {
      uuid?: string;
      reference?: string;
      status?: string;
    };
    collection?: {
      provider?: string;
      mode?: string;
    };
    redirect_url?: string;
  };
}

export function isSandboxMarzPayMode(mode: string | null | undefined): boolean {
  return mode?.trim().toLowerCase() === "sandbox";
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
    // A delayed, signed MarzPay success must still grant access if Vitu's
    // two-minute local timeout already expired the request.
    if (payment.status !== "pending" && payment.status !== "expired") {
      return { outcome: "not_pending" as const };
    }

    if (payment.productType === "developer_api") {
      if (payment.priceUgx !== 70_000 || paidAmountUgx < 70_000) {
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

function providerFailureReason(body: MarzPayWebhookBody, fallback: string): string {
  return cleanReason(
    body.transaction?.failure_reason
      ?? body.transaction?.error_message
      ?? body.transaction?.reason
      ?? body.transaction?.message
      ?? body.message
      ?? body.error,
    fallback,
  );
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

  const apiKey = process.env.MARZPAY_API_KEY;
  const apiSecret = process.env.MARZPAY_API_SECRET;
  if (!apiKey || !apiSecret) return "unavailable";

  try {
    const identifier = encodeURIComponent(payment.transactionRef);
    const response = await fetch(`https://wallet.wearemarz.com/api/v1/transactions/${identifier}`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return "unavailable";
    const details = await response.json().catch(() => null) as MarzPayWebhookBody | null;
    const transaction = details?.transaction;
    if (!transaction || transaction.reference !== payment.transactionRef) return "unavailable";
    const status = transaction.status?.toLowerCase();
    if (details?.event_type === "collection.failed" || status === "failed") {
      const updated = await updatePendingPaymentStatus(
        payment.transactionRef,
        "failed",
        providerFailureReason(details, "MarzPay reported that the payment failed. Check your mobile-money balance and try again."),
      );
      if (updated) sendPaymentPush(updated, "Payment failed", updated.statusReason ?? "Please try the payment again.");
      return updated ? "failed" : "pending";
    }
    if (details?.event_type === "collection.cancelled" || status === "cancelled") {
      const updated = await updatePendingPaymentStatus(
        payment.transactionRef,
        "cancelled",
        providerFailureReason(details, "MarzPay cancelled the payment request."),
      );
      if (updated) sendPaymentPush(updated, "Payment cancelled", updated.statusReason ?? "Start a new payment when you are ready.");
      return updated ? "cancelled" : "pending";
    }

    const paidAmount = Number(transaction?.amount?.raw);
    if (
      !["collection.completed", "collection.successful"].includes(details?.event_type ?? "")
      || !["completed", "successful"].includes(status ?? "")
      || transaction.amount?.currency?.toUpperCase() !== "UGX"
      || !Number.isSafeInteger(paidAmount)
      || paidAmount < payment.priceUgx
    ) return "pending";

    const result = await activateConfirmedPayment(payment.transactionRef, paidAmount);
    if (result.outcome === "activated") {
      await sendPaymentConfirmation(result.payment, payment.transactionRef);
      logger.info({ transactionRef: payment.transactionRef }, "Activated subscription after MarzPay status recheck");
      return "activated";
    }
    return "pending";
  } catch (err) {
    logger.warn({ err, transactionRef: payment.transactionRef }, "Could not recheck pending MarzPay payment");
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

function requestOrigin(req: Request): string {
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProto === "https" || forwardedProto === "http"
    ? forwardedProto
    : req.protocol;
  return `${protocol}://${req.get("host")}`;
}

function verifyMarzPaySignature(req: Request & { rawBody?: Buffer }): boolean {
  const secret = process.env.MARZPAY_WEBHOOK_SIGNING_SECRET;
  const timestampHeader = req.get("x-marzpay-timestamp") ?? "";
  const signatureHeader = req.get("x-marzpay-signature") ?? "";
  const rawBody = req.rawBody as Buffer | undefined;
  if (!secret || !rawBody || !/^\d+$/.test(timestampHeader)) return false;

  const timestamp = Number(timestampHeader);
  const age = Math.abs(Math.floor(Date.now() / 1000) - timestamp);
  if (!Number.isSafeInteger(timestamp) || age > MARZPAY_SIGNATURE_MAX_AGE_SECONDS) return false;

  const headerTimestamp = signatureHeader.match(/(?:^|,)t=(\d+)(?:,|$)/)?.[1];
  const receivedHex = signatureHeader.match(/(?:^|,)v1=([a-f0-9]{64})(?:,|$)/i)?.[1];
  if (headerTimestamp !== timestampHeader || !receivedHex) return false;

  const expectedHex = createHmac("sha256", secret)
    .update(`${timestampHeader}.${rawBody.toString("utf8")}`)
    .digest("hex");
  const expected = Buffer.from(expectedHex, "hex");
  const received = Buffer.from(receivedHex, "hex");
  return expected.length === received.length && timingSafeEqual(expected, received);
}

router.post("/marzpay/developer-api-checkout", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });
  const apiKey = process.env.MARZPAY_API_KEY;
  const apiSecret = process.env.MARZPAY_API_SECRET;
  if (!apiKey || !apiSecret) return res.status(503).json({ error: "Payments are temporarily unavailable" });
  const [user] = await db.select().from(usersTable).where(eq(usersTable.clerkUserId, auth.userId)).limit(1);
  const phone = normalizeUgandaPhone(user?.phone ?? null);
  if (!user?.email || !phone) {
    return res.status(400).json({ error: "Add your email and a valid Uganda mobile-money number to your profile before paying" });
  }
  const transactionRef = randomUUID();
  const [payment] = await db.insert(paymentRequestsTable).values({
    clerkUserId: auth.userId, userEmail: user.email, userName: user.name || "Vitu Developer",
    planId: 0, planLabel: "Developer API monthly access", productType: "developer_api",
    priceUgx: 70_000, transactionRef, paymentMethod: "MarzPay mobile money", status: "pending",
  }).returning();
  const form = new FormData();
  form.set("phone_number", phone);
  form.set("amount", "70000"); form.set("country", "UG"); form.set("reference", transactionRef);
  form.set("description", "Vitu Movies Developer API - Monthly access");
  form.set("callback_url", `${requestOrigin(req)}/api/payments/marzpay/webhook`);
  form.set("metadata", JSON.stringify([
    { vituPaymentRequestId: String(payment.id) },
    { vituUserId: String(user.id), isPII: true },
    { productType: "developer_api" },
  ]));
  try {
    const response = await fetch("https://wallet.wearemarz.com/api/v1/collect-money", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`,
        Accept: "application/json",
      },
      body: form,
    });
    const result = await response.json().catch(() => null) as MarzPayCollectionResponse | null;
    if (!response.ok || (!result?.success && result?.status !== "success")) {
      const reason = cleanReason(result?.message, "MarzPay could not start the payment. Please try again.");
      await db.update(paymentRequestsTable).set({ status: "failed", statusReason: reason, updatedAt: new Date() }).where(eq(paymentRequestsTable.id, payment.id));
      logger.error({ statusCode: response.status, paymentId: payment.id, message: result?.message }, "MarzPay developer API collection request failed");
      return res.status(502).json({ error: reason });
    }
    if (isSandboxMarzPayMode(result.data?.collection?.mode)) {
      const reason = "MarzPay accepted this request in sandbox mode, so no live mobile-money prompt was sent. Please try again after live collections are enabled.";
      await db.update(paymentRequestsTable).set({ status: "failed", statusReason: reason, updatedAt: new Date() }).where(eq(paymentRequestsTable.id, payment.id));
      logger.error({ paymentId: payment.id, collectionMode: result.data?.collection?.mode }, "MarzPay developer API request was accepted in sandbox mode");
      return res.status(503).json({ error: reason });
    }
    const expiresAt = new Date(Date.now() + PAYMENT_CONFIRMATION_TIMEOUT_MS);
    await db.update(paymentRequestsTable).set({ expiresAt, statusReason: PAYMENT_WAITING_REASON, updatedAt: new Date() }).where(eq(paymentRequestsTable.id, payment.id));
    return res.status(201).json({ success: true, reference: transactionRef, expiresAt: expiresAt.toISOString(), message: "Approve the mobile-money prompt on your phone." });
  } catch (err) {
    await db.update(paymentRequestsTable).set({ status: "failed", statusReason: "Could not reach MarzPay.", updatedAt: new Date() }).where(eq(paymentRequestsTable.id, payment.id));
    logger.error({ err, paymentId: payment.id }, "Developer API payment initiation failed");
    return res.status(502).json({ error: "Could not reach MarzPay. Please try again." });
  }
});

router.post("/marzpay/checkout", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });

  const planId = Number(req.body?.planId);
  if (!Number.isSafeInteger(planId) || planId <= 0) {
    return res.status(400).json({ error: "Invalid plan" });
  }
  const apiKey = process.env.MARZPAY_API_KEY;
  const apiSecret = process.env.MARZPAY_API_SECRET;
  if (!apiKey || !apiSecret) {
    logger.error("MarzPay API credentials are not configured");
    return res.status(503).json({ error: "Payments are temporarily unavailable" });
  }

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

  const transactionRef = randomUUID();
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
      paymentMethod: "MarzPay mobile money",
      status: "pending",
    })
    .returning();

  const form = new FormData();
  form.set("phone_number", phone);
  form.set("amount", String(plan.priceUgx));
  form.set("country", "UG");
  form.set("reference", transactionRef);
  form.set("description", `Vitu Movies - ${plan.label}`);
  form.set("callback_url", `${requestOrigin(req)}/api/payments/marzpay/webhook`);
  form.set("metadata", JSON.stringify([
    { vituPaymentRequestId: String(payment.id) },
    { vituUserId: String(user.id), isPII: true },
    { vituPlanId: String(plan.id) },
  ]));

  let response: Response;
  let result: MarzPayCollectionResponse | null;
  try {
    const authorization = Buffer.from(`${apiKey}:${apiSecret}`).toString("base64");
    response = await fetch("https://wallet.wearemarz.com/api/v1/collect-money", {
      method: "POST",
      headers: {
        Authorization: `Basic ${authorization}`,
        Accept: "application/json",
      },
      body: form,
    });
    result = await response.json().catch(() => null) as MarzPayCollectionResponse | null;
  } catch (err) {
    const reason = "Could not reach MarzPay to start the payment. Please try again.";
    await db
      .update(paymentRequestsTable)
      .set({ status: "failed", statusReason: reason, updatedAt: new Date() })
      .where(eq(paymentRequestsTable.id, payment.id));
    logger.error({ err, paymentId: payment.id }, "Failed to reach MarzPay");
    sendPaymentPush(payment, "Payment failed", reason);
    return res.status(502).json({ error: reason });
  }

  if (!response.ok || (!result?.success && result?.status !== "success")) {
    const reason = cleanReason(result?.message, "MarzPay could not start the payment. Please try again.");
    await db
      .update(paymentRequestsTable)
      .set({ status: "failed", statusReason: reason, updatedAt: new Date() })
      .where(eq(paymentRequestsTable.id, payment.id));
    logger.error(
      { statusCode: response.status, paymentId: payment.id, message: result?.message },
      "MarzPay collection request failed",
    );
    sendPaymentPush(payment, "Payment failed", reason);
    return res.status(502).json({ error: reason });
  }

  const collectionMode = result.data?.collection?.mode?.trim().toLowerCase() ?? null;
  logger.info({
    paymentId: payment.id,
    provider: result.data?.collection?.provider?.trim().toLowerCase() ?? null,
    collectionMode,
    transactionStatus: result.data?.transaction?.status?.trim().toLowerCase() ?? null,
  }, "MarzPay collection accepted");
  if (isSandboxMarzPayMode(collectionMode)) {
    const reason = "MarzPay accepted this request in sandbox mode, so no live mobile-money prompt was sent. Please try again after live collections are enabled.";
    await db
      .update(paymentRequestsTable)
      .set({ status: "failed", statusReason: reason, updatedAt: new Date() })
      .where(eq(paymentRequestsTable.id, payment.id));
    sendPaymentPush(payment, "Payment could not start", reason);
    return res.status(503).json({ error: reason });
  }

  const expiresAt = new Date(Date.now() + PAYMENT_CONFIRMATION_TIMEOUT_MS);
  const statusReason = PAYMENT_WAITING_REASON;
  const [awaitingPayment] = await db
    .update(paymentRequestsTable)
    .set({ statusReason, expiresAt, updatedAt: new Date() })
    .where(and(
      eq(paymentRequestsTable.id, payment.id),
      eq(paymentRequestsTable.status, "pending"),
    ))
    .returning();
  if (!awaitingPayment) {
    logger.error({ paymentId: payment.id }, "Could not save initiated MarzPay collection deadline");
    return res.status(500).json({
      error: "Payment was started but its status could not be saved. Check payment history before trying again.",
    });
  }
  const timeoutNotice = "Vitu will mark this request expired after 2 minutes without confirmation. The MarzPay mobile-money prompt may still complete, so check payment history before starting another payment.";
  const message = `${result.message ?? "Approve the mobile-money prompt on your phone."} ${timeoutNotice}`;
  sendPaymentPush(awaitingPayment, "Payment awaiting confirmation", `${statusReason} ${timeoutNotice}`);

  return res.status(201).json({
    success: true,
    reference: transactionRef,
    status: result.data?.transaction?.status ?? "pending",
    statusReason,
    expiresAt: expiresAt.toISOString(),
    redirectUrl: result.data?.redirect_url ?? null,
    message,
  });
});

router.post("/marzpay/webhook", async (req, res) => {
  if (!process.env.MARZPAY_WEBHOOK_SIGNING_SECRET) {
    logger.error("MARZPAY_WEBHOOK_SIGNING_SECRET is not configured");
    return res.status(503).json({ error: "Webhook is not configured" });
  }
  if (!verifyMarzPaySignature(req)) {
    req.log.warn("Rejected MarzPay callback without a valid signature; enable signed outgoing webhooks in MarzPay");
    return res.status(401).json({ error: "Invalid webhook signature" });
  }

  const body = req.body as MarzPayWebhookBody;
  const transaction = body.transaction;
  const transactionRef = transaction?.reference?.trim();
  const providerStatus = transaction?.status?.toLowerCase();
  const isFailure = body.event_type === "collection.failed" || providerStatus === "failed";
  const isCancelled = body.event_type === "collection.cancelled" || providerStatus === "cancelled";

  if (isFailure || isCancelled) {
    if (!transactionRef) return res.status(400).json({ error: "Invalid final transaction payload" });
    const status = isCancelled ? "cancelled" : "failed";
    const fallback = isCancelled
      ? "MarzPay cancelled the payment request."
      : "MarzPay reported that the payment failed. Check your mobile-money balance and try again.";
    const reason = providerFailureReason(body, fallback);
    try {
      const updated = await updatePendingPaymentStatus(transactionRef, status, reason);
      if (updated) {
        sendPaymentPush(updated, status === "cancelled" ? "Payment cancelled" : "Payment failed", reason);
      }
      return res.json({ success: true, ignored: !updated });
    } catch (err) {
      logger.error({ err, transactionRef }, "Failed to process MarzPay failure callback");
      return res.status(500).json({ error: "Failed to process webhook" });
    }
  }

  if (body.event_type !== "collection.completed" || providerStatus !== "completed") {
    return res.json({ success: true, ignored: true });
  }

  const currency = transaction?.amount?.currency?.toUpperCase();
  const paidAmount = Number(transaction?.amount?.raw);
  if (!transactionRef || currency !== "UGX" || !Number.isSafeInteger(paidAmount) || paidAmount <= 0) {
    return res.status(400).json({ error: "Invalid completed transaction payload" });
  }

  try {
    const result = await activateConfirmedPayment(transactionRef, paidAmount);

    if (result.outcome === "unmatched") {
      logger.warn({ transactionRef }, "MarzPay webhook did not match exactly one payment request");
      return res.status(202).json({ success: true, pendingMatch: true });
    }
    if (result.outcome === "amount_mismatch") {
      const reason = "The amount confirmed by MarzPay does not match the selected plan. Your payment is awaiting review.";
      const updated = await updatePendingPaymentReason(transactionRef, reason);
      if (updated) sendPaymentPush(updated, "Payment needs review", reason);
      logger.warn(
        { transactionRef, paidAmount, requestedAmount: result.payment.priceUgx },
        "MarzPay webhook amount was below the requested plan price or the stored plan price changed",
      );
      return res.status(202).json({ success: true, pendingReview: true });
    }
    if (result.outcome !== "activated") {
      return res.json({ success: true, ignored: true });
    }

    await sendPaymentConfirmation(result.payment, transactionRef);

    return res.json({ success: true });
  } catch (err) {
    logger.error({ err, transactionRef }, "Failed to process MarzPay webhook");
    return res.status(500).json({ error: "Failed to process webhook" });
  }
});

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
