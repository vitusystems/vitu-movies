import { Router, type Request } from "express";
import { getAuth } from "@clerk/express";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { db } from "@workspace/db";
import { paymentRequestsTable, usersTable, subscriptionPlansTable } from "@workspace/db";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { sendSubscriptionApprovedEmail } from "../lib/email";
import { logger } from "../lib/logger";
import { requireAdmin } from "../lib/admin-auth";
import { getPlanDurationDays, normalizePlanDuration } from "../lib/subscription-entitlements";

const router = Router();
const MARZPAY_SIGNATURE_MAX_AGE_SECONDS = 5 * 60;
const PROVIDER_RECHECK_COOLDOWN_MS = 60_000;
const providerRecheckAt = new Map<string, number>();

interface MarzPayWebhookBody {
  event_type?: string;
  transaction?: {
    uuid?: string;
    reference?: string;
    status?: string;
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
    redirect_url?: string;
  };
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
    if (payment.status !== "pending") return { outcome: "not_pending" as const };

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

    let expiresAt: Date | null = null;
    if (duration !== "lifetime") {
      const base = user.subscriptionExpiresAt && user.subscriptionExpiresAt > new Date()
        ? user.subscriptionExpiresAt.getTime()
        : Date.now();
      expiresAt = new Date(base + durationDays * 24 * 60 * 60 * 1000);
    }

    await tx
      .update(paymentRequestsTable)
      .set({ status: "paid", updatedAt: new Date() })
      .where(and(
        eq(paymentRequestsTable.id, payment.id),
        eq(paymentRequestsTable.status, "pending"),
      ));
    await tx
      .update(usersTable)
      .set({
        isSubscribed: true,
        subscriptionPlan: duration,
        subscriptionExpiresAt: expiresAt,
      })
      .where(eq(usersTable.id, user.id));

    return { outcome: "activated" as const, payment };
  });
}

async function sendPaymentConfirmation(payment: {
  userEmail: string;
  userName: string;
  planLabel: string;
}, transactionRef: string) {
  await sendSubscriptionApprovedEmail({
    to: payment.userEmail,
    userName: payment.userName,
    planLabel: payment.planLabel,
  }).catch((err) => logger.error({ err, transactionRef }, "Failed to send webhook approval email"));
}

async function recheckPendingPayment(payment: typeof paymentRequestsTable.$inferSelect): Promise<void> {
  const now = Date.now();
  const lastCheck = providerRecheckAt.get(payment.transactionRef);
  if (lastCheck && now - lastCheck < PROVIDER_RECHECK_COOLDOWN_MS) return;
  providerRecheckAt.set(payment.transactionRef, now);
  if (providerRecheckAt.size > 2_000) {
    for (const [reference, checkedAt] of providerRecheckAt) {
      if (now - checkedAt > 10 * PROVIDER_RECHECK_COOLDOWN_MS) providerRecheckAt.delete(reference);
    }
  }

  const apiKey = process.env.MARZPAY_API_KEY;
  const apiSecret = process.env.MARZPAY_API_SECRET;
  if (!apiKey || !apiSecret) return;

  try {
    const identifier = encodeURIComponent(payment.transactionRef);
    const response = await fetch(`https://wallet.wearemarz.com/api/v1/transactions/${identifier}`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return;
    const details = await response.json().catch(() => null) as MarzPayWebhookBody | null;
    const transaction = details?.transaction;
    const paidAmount = Number(transaction?.amount?.raw);
    if (
      details?.event_type !== "collection.completed"
      || transaction?.status !== "completed"
      || transaction.reference !== payment.transactionRef
      || transaction.amount?.currency?.toUpperCase() !== "UGX"
      || !Number.isSafeInteger(paidAmount)
      || paidAmount < payment.priceUgx
    ) return;

    const result = await activateConfirmedPayment(payment.transactionRef, paidAmount);
    if (result.outcome === "activated") {
      await sendPaymentConfirmation(result.payment, payment.transactionRef);
      logger.info({ transactionRef: payment.transactionRef }, "Activated subscription after MarzPay status recheck");
    }
  } catch (err) {
    logger.warn({ err, transactionRef: payment.transactionRef }, "Could not recheck pending MarzPay payment");
  }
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

  try {
    const authorization = Buffer.from(`${apiKey}:${apiSecret}`).toString("base64");
    const response = await fetch("https://wallet.wearemarz.com/api/v1/collect-money", {
      method: "POST",
      headers: {
        Authorization: `Basic ${authorization}`,
        Accept: "application/json",
      },
      body: form,
    });
    const result = await response.json().catch(() => null) as MarzPayCollectionResponse | null;
    if (!response.ok || (!result?.success && result?.status !== "success")) {
      await db
        .update(paymentRequestsTable)
        .set({ status: "failed", updatedAt: new Date() })
        .where(eq(paymentRequestsTable.id, payment.id));
      logger.error(
        { statusCode: response.status, paymentId: payment.id, message: result?.message },
        "MarzPay collection request failed",
      );
      return res.status(502).json({ error: result?.message ?? "Could not start the payment" });
    }

    return res.status(201).json({
      success: true,
      reference: transactionRef,
      status: result.data?.transaction?.status ?? "pending",
      redirectUrl: result.data?.redirect_url ?? null,
      message: result.message ?? "Approve the mobile-money prompt on your phone.",
    });
  } catch (err) {
    await db
      .update(paymentRequestsTable)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(paymentRequestsTable.id, payment.id));
    logger.error({ err, paymentId: payment.id }, "Failed to reach MarzPay");
    return res.status(502).json({ error: "Could not reach the payment provider" });
  }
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
  if (body.event_type !== "collection.completed" || body.transaction?.status !== "completed") {
    return res.json({ success: true, ignored: true });
  }

  const transactionRef = body.transaction.reference?.trim();
  const currency = body.transaction.amount?.currency?.toUpperCase();
  const paidAmount = Number(body.transaction.amount?.raw);
  if (!transactionRef || currency !== "UGX" || !Number.isSafeInteger(paidAmount) || paidAmount <= 0) {
    return res.status(400).json({ error: "Invalid completed transaction payload" });
  }

  try {
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${transactionRef}))`);

      const matches = await tx
        .select()
        .from(paymentRequestsTable)
        .where(eq(paymentRequestsTable.transactionRef, transactionRef))
        .limit(2);
      if (matches.length !== 1) return { outcome: "unmatched" as const };

      const payment = matches[0];
      if (payment.status === "paid" || payment.status === "approved") {
        return { outcome: "already_approved" as const };
      }
      if (payment.status !== "pending") return { outcome: "not_pending" as const };

      const [plan] = await tx
        .select()
        .from(subscriptionPlansTable)
        .where(eq(subscriptionPlansTable.id, payment.planId))
        .limit(1);
      if (!plan || paidAmount !== payment.priceUgx || paidAmount !== plan.priceUgx) {
        return { outcome: "amount_mismatch" as const };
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

      let expiresAt: Date | null = null;
      if (duration !== "lifetime") {
        const base = user.subscriptionExpiresAt && user.subscriptionExpiresAt > new Date()
          ? user.subscriptionExpiresAt.getTime()
          : Date.now();
        expiresAt = new Date(base + durationDays * 24 * 60 * 60 * 1000);
      }

      await tx
        .update(paymentRequestsTable)
        .set({ status: "paid", updatedAt: new Date() })
        .where(and(
          eq(paymentRequestsTable.id, payment.id),
          eq(paymentRequestsTable.status, "pending"),
        ));
      await tx
        .update(usersTable)
        .set({
          isSubscribed: true,
          subscriptionPlan: duration,
          subscriptionExpiresAt: expiresAt,
        })
        .where(eq(usersTable.id, user.id));

      return { outcome: "approved" as const, payment };
    });

    if (result.outcome === "unmatched") {
      logger.warn({ transactionRef }, "MarzPay webhook did not match exactly one payment request");
      return res.status(202).json({ success: true, pendingMatch: true });
    }
    if (result.outcome === "amount_mismatch") {
      logger.warn({ transactionRef, paidAmount }, "MarzPay webhook amount did not match the requested plan");
      return res.status(202).json({ success: true, pendingReview: true });
    }
    if (result.outcome !== "approved") {
      return res.json({ success: true, ignored: true });
    }

    await sendSubscriptionApprovedEmail({
      to: result.payment.userEmail,
      userName: result.payment.userName,
      planLabel: result.payment.planLabel,
    }).catch((err) => logger.error({ err, transactionRef }, "Failed to send webhook approval email"));

    return res.json({ success: true });
  } catch (err) {
    logger.error({ err, transactionRef }, "Failed to process MarzPay webhook");
    return res.status(500).json({ error: "Failed to process webhook" });
  }
});

router.get("/mine", async (req, res) => {
  const auth = getAuth(req);
  if (!auth?.userId) return res.status(401).json({ error: "Unauthorized" });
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
  const bucket = sql<string>`to_char(date_trunc(${granularity}, ${paymentRequestsTable.createdAt}), 'YYYY-MM-DD')`;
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
      failedCount: failed.count + rejected.count,
      failedAmountUgx: failed.totalUgx + rejected.totalUgx,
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
