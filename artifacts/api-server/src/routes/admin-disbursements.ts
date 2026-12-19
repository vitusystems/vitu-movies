import { Router } from "express";
import { createNylonPay, type TransactionStatus } from "@nile-squad/nylonpay-ts";
import { db } from "@workspace/db";
import {
  adminDisbursementsTable,
  paymentRequestsTable,
  subAdminsTable,
  withdrawalsTable,
} from "@workspace/db";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  CreateAdminDisbursementBody,
  GetAdminDisbursementsResponse,
  VerifyDisbursementPhoneBody,
  VerifyDisbursementPhoneResponse,
} from "@workspace/api-zod";
import { requireAdmin } from "../lib/admin-auth";
import { calculateDisbursementLedger } from "../lib/admin-disbursement-ledger";
import { logger } from "../lib/logger";

const router = Router();
const TERMINAL_STATUSES = ["successful", "failed", "cancelled"] as const;
const RESERVED_PAYOUT_STATUSES = ["initiating", "pending", "processing", "on_hold", "initiation_unknown"] as const;
const RESERVED_VJ_STATUSES = ["pending", "approved"] as const;
const RECONCILE_AFTER_MS = 30_000;
const MAX_RECONCILE_PER_REQUEST = 5;

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

function getNylonPay() {
  const apiKey = process.env.NYLONPAY_API_KEY;
  const apiSecret = process.env.NYLONPAY_API_SECRET;
  if (!apiKey || !apiSecret) return null;
  return createNylonPay({ apiKey, apiSecret, onDelayed: "return" });
}

export function normalizeUgandaPhone(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  const normalized = digits.startsWith("0")
    ? `+256${digits.slice(1)}`
    : digits.startsWith("256")
      ? `+${digits}`
      : value.trim().startsWith("+")
        ? `+${digits}`
        : "";
  return /^\+256\d{9}$/.test(normalized) ? normalized : null;
}

function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  const isInternationalUganda = digits.startsWith("256");
  const prefixLength = isInternationalUganda ? 3 : digits.startsWith("0") ? 2 : Math.min(3, digits.length - 3);
  const prefix = `${isInternationalUganda ? "+" : ""}${digits.slice(0, prefixLength)}`;
  return `${prefix}${"•".repeat(Math.max(3, digits.length - prefixLength - 3))}${digits.slice(-3)}`;
}

function maskAccount(value: string): string {
  const compact = value.replace(/\s+/g, "");
  return `${"•".repeat(Math.max(4, compact.length - 4))}${compact.slice(-4)}`;
}

function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, maxLength) : null;
}

function localStatus(status: TransactionStatus): typeof adminDisbursementsTable.$inferSelect.status {
  return status;
}

function statusCopy(status: string): string {
  switch (status) {
    case "pending": return "Waiting for the payout provider.";
    case "processing": return "The payout provider is processing this transfer.";
    case "on_hold": return "The payout provider is reviewing this transfer.";
    case "successful": return "Funds were sent successfully.";
    case "failed": return "The payout provider reported that this transfer failed.";
    case "cancelled": return "The payout was cancelled by the provider.";
    case "initiation_unknown": return "Payout status is being checked. Do not submit it again.";
    default: return "The payout is being started.";
  }
}

function legacyVjStatusCopy(status: string): string {
  switch (status) {
    case "paid": return "Paid";
    case "approved": return "Approved";
    case "rejected": return "Rejected";
    default: return "Pending";
  }
}

async function updatePayoutStatus(input: {
  reference: string;
  status: typeof adminDisbursementsTable.$inferSelect.status;
  providerTransactionId?: string | null;
}) {
  const terminal = TERMINAL_STATUSES.includes(input.status as (typeof TERMINAL_STATUSES)[number]);
  const [updated] = await db.update(adminDisbursementsTable)
    .set({
      status: input.status,
      statusText: statusCopy(input.status),
      failureReason: input.status === "failed" ? "Nylon Pay reported that this payout failed." : null,
      providerTransactionId: input.providerTransactionId ?? undefined,
      updatedAt: new Date(),
      processedAt: terminal ? new Date() : null,
    })
    .where(and(
      eq(adminDisbursementsTable.reference, input.reference),
      inArray(adminDisbursementsTable.status, [...RESERVED_PAYOUT_STATUSES]),
    ))
    .returning();

  // Terminal provider outcomes are final. Never let a delayed "processing" event
  // overwrite a successful, failed, or cancelled payout.
  if (!updated) return null;
  return updated ?? null;
}

export async function reconcileAdminDisbursement(reference: string): Promise<void> {
  const nylonPay = getNylonPay();
  if (!nylonPay) return;
  const [record] = await db.select().from(adminDisbursementsTable)
    .where(eq(adminDisbursementsTable.reference, reference)).limit(1);
  if (!record || !RESERVED_PAYOUT_STATUSES.includes(record.status as (typeof RESERVED_PAYOUT_STATUSES)[number])) return;

  const result = await nylonPay.getTransaction({ reference });
  if (!result.isOk) return;
  const transaction = result.value;
  if (
    transaction.type !== "payout"
    || transaction.reference !== record.reference
    || transaction.amount !== record.amountUgx
    || transaction.currency !== "UGX"
  ) return;

  await updatePayoutStatus({
    reference,
    status: localStatus(transaction.status),
    providerTransactionId: transaction.id,
  });
}

export function receiveAdminDisbursementWebhook(reference: string) {
  return reconcileAdminDisbursement(reference);
}

function serializeRecord(record: typeof adminDisbursementsTable.$inferSelect) {
  return {
    id: record.id,
    reference: record.reference,
    sourceType: "admin" as const,
    amountUgx: record.amountUgx,
    recipientType: record.recipientType,
    recipientName: record.recipientName,
    recipientPhoneMasked: record.recipientPhoneMasked,
    phoneRegisteredName: record.phoneRegisteredName,
    accountNumberMasked: record.accountNumberMasked,
    bankName: record.bankName,
    status: record.status,
    statusText: record.statusText,
    failureReason: record.failureReason,
    description: record.description,
    providerTransactionId: record.providerTransactionId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    processedAt: record.processedAt,
  };
}

async function readLedger() {
  const [
    [collectionRow],
    [payoutRow],
    [vjWithdrawalRow],
    transactions,
    vjWithdrawals,
  ] = await Promise.all([
    db.select({
      collected: sql<number>`coalesce(sum(${paymentRequestsTable.priceUgx}), 0)`,
    }).from(paymentRequestsTable)
      .where(inArray(paymentRequestsTable.status, ["paid", "approved"])),
    db.select({
      completed: sql<number>`coalesce(sum(case when ${adminDisbursementsTable.status} = 'successful' then ${adminDisbursementsTable.amountUgx} else 0 end), 0)`,
      reserved: sql<number>`coalesce(sum(case when ${adminDisbursementsTable.status} in ('initiating','pending','processing','on_hold','initiation_unknown') then ${adminDisbursementsTable.amountUgx} else 0 end), 0)`,
    }).from(adminDisbursementsTable),
    db.select({
      completed: sql<number>`coalesce(sum(case when ${withdrawalsTable.status} = 'paid' then ${withdrawalsTable.amountUgx} else 0 end), 0)`,
      reserved: sql<number>`coalesce(sum(case when ${withdrawalsTable.status} in ('pending','approved') then ${withdrawalsTable.amountUgx} else 0 end), 0)`,
    }).from(withdrawalsTable),
    db.select().from(adminDisbursementsTable).orderBy(desc(adminDisbursementsTable.createdAt)),
    db.select({
      withdrawal: withdrawalsTable,
      displayName: subAdminsTable.displayName,
      username: subAdminsTable.username,
    }).from(withdrawalsTable)
      .leftJoin(subAdminsTable, eq(subAdminsTable.id, withdrawalsTable.subAdminId))
      .orderBy(desc(withdrawalsTable.requestedAt)),
  ]);

  const summary = calculateDisbursementLedger({
    collectedUgx: Number(collectionRow?.collected ?? 0),
    completedDisbursementsUgx: Number(payoutRow?.completed ?? 0) + Number(vjWithdrawalRow?.completed ?? 0),
    reservedDisbursementsUgx: Number(payoutRow?.reserved ?? 0) + Number(vjWithdrawalRow?.reserved ?? 0),
  });
  const adminTransactions = transactions.map(serializeRecord);
  const legacyVjTransactions = vjWithdrawals.map(({ withdrawal, displayName, username }) => ({
    id: -withdrawal.id,
    reference: `vj-withdrawal-${withdrawal.id}`,
    sourceType: "vj_withdrawal" as const,
    amountUgx: withdrawal.amountUgx,
    recipientType: "mobile_money" as const,
    recipientName: displayName || username || "VJ account",
    recipientPhoneMasked: maskPhone(withdrawal.mobileMoneyNumber),
    phoneRegisteredName: null,
    accountNumberMasked: null,
    bankName: null,
    status: withdrawal.status,
    statusText: legacyVjStatusCopy(withdrawal.status),
    failureReason: withdrawal.status === "rejected" ? withdrawal.notes : null,
    description: withdrawal.notes || "VJ withdrawal",
    providerTransactionId: null,
    createdAt: withdrawal.requestedAt,
    updatedAt: withdrawal.processedAt ?? withdrawal.requestedAt,
    processedAt: withdrawal.processedAt,
  }));
  return {
    summary,
    transactions: [...adminTransactions, ...legacyVjTransactions]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
  };
}

router.post("/verify-phone", requireAdmin, async (req, res): Promise<void> => {
  const parsed = VerifyDisbursementPhoneBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid Ugandan mobile-money number." });
    return;
  }
  const phoneNumber = normalizeUgandaPhone(parsed.data.phoneNumber);
  if (!phoneNumber) {
    res.status(400).json({ error: "Enter a valid Ugandan number, such as 0772 123 456." });
    return;
  }
  const nylonPay = getNylonPay();
  if (!nylonPay) {
    res.status(503).json({ error: "Nylon Pay is not configured for phone verification." });
    return;
  }

  const result = await nylonPay.verifyPhone({ phoneNumber });
  if (!result.isOk) {
    req.log.warn({ reason: "provider_verification_unavailable" }, "Nylon Pay phone verification failed");
    res.status(502).json({ error: "Could not verify this number right now. Try again before sending funds." });
    return;
  }
  res.json(VerifyDisbursementPhoneResponse.parse({
    phoneNumber,
    verified: result.value.verified,
    customerName: result.value.verified ? cleanText(result.value.customerName, 120) ?? "" : "",
  }));
});

router.get("/", requireAdmin, async (_req, res): Promise<void> => {
  const nylonPay = getNylonPay();
  if (nylonPay) {
    const staleBefore = Date.now() - RECONCILE_AFTER_MS;
    const pending = await db.select({
      reference: adminDisbursementsTable.reference,
      updatedAt: adminDisbursementsTable.updatedAt,
    }).from(adminDisbursementsTable)
      .where(inArray(adminDisbursementsTable.status, [...RESERVED_PAYOUT_STATUSES]))
      .orderBy(adminDisbursementsTable.updatedAt)
      .limit(25);
    const needsReconcile = pending
      .filter((record) => record.updatedAt.getTime() <= staleBefore)
      .slice(0, MAX_RECONCILE_PER_REQUEST);
    for (const record of needsReconcile) {
      try {
        await reconcileAdminDisbursement(record.reference);
      } catch (error) {
        logger.warn({ reference: record.reference, error }, "Could not refresh a pending admin payout");
      }
    }
  }
  res.json(GetAdminDisbursementsResponse.parse(await readLedger()));
});

router.post("/", requireAdmin, async (req, res): Promise<void> => {
  const parsed = CreateAdminDisbursementBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid amount and payout destination." });
    return;
  }
  const input = parsed.data;
  if (!Number.isSafeInteger(input.amountUgx)) {
    res.status(400).json({ error: "The amount must be a whole number of UGX." });
    return;
  }
  const phoneNumber = normalizeUgandaPhone(input.phoneNumber);
  if (!phoneNumber) {
    res.status(400).json({ error: "Enter a valid Ugandan number, such as 0772 123 456." });
    return;
  }

  const accountHolderName = input.recipientType === "bank"
    ? cleanText(input.accountHolderName, 120)
    : null;
  const accountNumber = input.recipientType === "bank"
    ? cleanText(input.accountNumber, 40)?.replace(/\s+/g, "") ?? null
    : phoneNumber;
  const bankName = input.recipientType === "bank" ? cleanText(input.bankName, 120) : null;
  if (input.recipientType === "bank" && (!accountHolderName || !accountNumber || !bankName)) {
    res.status(400).json({ error: "For bank transfers, enter the bank, account number, and account holder name." });
    return;
  }

  const prior = await db.select().from(adminDisbursementsTable)
    .where(eq(adminDisbursementsTable.idempotencyKey, input.idempotencyKey)).limit(1);
  if (prior[0]) {
    const sameRequest = prior[0].amountUgx === input.amountUgx
      && prior[0].recipientType === input.recipientType
      && prior[0].recipientPhoneMasked === maskPhone(phoneNumber)
      && prior[0].accountNumberMasked === (input.recipientType === "bank" ? maskAccount(accountNumber!) : null)
      && prior[0].bankName === bankName
      && prior[0].recipientName === (accountHolderName ?? prior[0].phoneRegisteredName);
    if (!sameRequest) {
      res.status(409).json({ error: "This confirmation key was already used for a different payout." });
      return;
    }
    res.status(201).json(serializeRecord(prior[0]));
    return;
  }

  const nylonPay = getNylonPay();
  if (!nylonPay) {
    res.status(503).json({ error: "Nylon Pay is not configured for payouts." });
    return;
  }
  const verification = await nylonPay.verifyPhone({ phoneNumber });
  if (!verification.isOk || !verification.value.verified) {
    res.status(400).json({
      error: verification.isOk
        ? "The phone number is not registered to an active mobile-money account."
        : "Could not verify this number. Try again before sending funds.",
    });
    return;
  }
  const phoneRegisteredName = cleanText(verification.value.customerName, 120);
  if (!phoneRegisteredName) {
    res.status(400).json({ error: "The provider did not return a verified account name." });
    return;
  }
  const recipientName = accountHolderName ?? phoneRegisteredName;
  const description = cleanText(input.description, 240) ?? "Vitu admin disbursement";

  const reservation = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('vitu_admin_disbursement_ledger'))`);
    const [existing] = await tx.select().from(adminDisbursementsTable)
      .where(eq(adminDisbursementsTable.idempotencyKey, input.idempotencyKey)).limit(1);
    if (existing) return { ok: true as const, duplicate: true as const, record: existing };

    const [collectionRow] = await tx.select({
      collected: sql<number>`coalesce(sum(${paymentRequestsTable.priceUgx}), 0)`,
    }).from(paymentRequestsTable)
      .where(inArray(paymentRequestsTable.status, ["paid", "approved"]));
    const [payoutRow] = await tx.select({
      completed: sql<number>`coalesce(sum(case when ${adminDisbursementsTable.status} = 'successful' then ${adminDisbursementsTable.amountUgx} else 0 end), 0)`,
      reserved: sql<number>`coalesce(sum(case when ${adminDisbursementsTable.status} in ('initiating','pending','processing','on_hold','initiation_unknown') then ${adminDisbursementsTable.amountUgx} else 0 end), 0)`,
    }).from(adminDisbursementsTable);
    const [vjWithdrawalRow] = await tx.select({
      completed: sql<number>`coalesce(sum(case when ${withdrawalsTable.status} = 'paid' then ${withdrawalsTable.amountUgx} else 0 end), 0)`,
      reserved: sql<number>`coalesce(sum(case when ${withdrawalsTable.status} in ('pending','approved') then ${withdrawalsTable.amountUgx} else 0 end), 0)`,
    }).from(withdrawalsTable);
    const ledger = calculateDisbursementLedger({
      collectedUgx: Number(collectionRow?.collected ?? 0),
      completedDisbursementsUgx: Number(payoutRow?.completed ?? 0) + Number(vjWithdrawalRow?.completed ?? 0),
      reservedDisbursementsUgx: Number(payoutRow?.reserved ?? 0) + Number(vjWithdrawalRow?.reserved ?? 0),
    });
    if (input.amountUgx > ledger.availableUgx) {
      return { ok: false as const, availableUgx: ledger.availableUgx };
    }

    const [record] = await tx.insert(adminDisbursementsTable).values({
      idempotencyKey: input.idempotencyKey,
      reference: input.idempotencyKey,
      amountUgx: input.amountUgx,
      recipientType: input.recipientType,
      recipientName,
      recipientPhoneMasked: maskPhone(phoneNumber),
      phoneRegisteredName,
      accountNumberMasked: input.recipientType === "bank" ? maskAccount(accountNumber!) : null,
      bankName,
      status: "initiating",
      statusText: statusCopy("initiating"),
      description,
    }).returning();
    return { ok: true as const, duplicate: false as const, record };
  });

  if (!reservation.ok) {
    res.status(400).json({
      error: `Insufficient available balance. Current available balance: UGX ${reservation.availableUgx.toLocaleString("en-UG")}.`,
    });
    return;
  }

  const record = reservation.record;
  if (reservation.duplicate) {
    const sameRequest = record.amountUgx === input.amountUgx
      && record.recipientType === input.recipientType
      && record.recipientPhoneMasked === maskPhone(phoneNumber)
      && record.accountNumberMasked === (input.recipientType === "bank" ? maskAccount(accountNumber!) : null)
      && record.bankName === bankName
      && record.recipientName === (accountHolderName ?? record.phoneRegisteredName);
    if (!sameRequest) {
      res.status(409).json({ error: "This confirmation key was already used for a different payout." });
      return;
    }
    res.status(201).json(serializeRecord(record));
    return;
  }

  const providerDestination = {
    accountHolderName: recipientName,
    accountNumber: accountNumber!,
    phone: phoneNumber,
    ...(bankName ? { bankName } : {}),
  };

  try {
    const payout = await nylonPay.makePayout({
      amount: input.amountUgx,
      currency: "UGX",
      customer: { name: phoneRegisteredName, phoneNumber },
      destination: providerDestination,
      description,
      reference: record.reference,
      metadata: { source: "vitu-admin-dashboard", recipientType: input.recipientType },
    });

    payout.on("processing", ({ transaction }) => {
      if (!transaction) return;
      void updatePayoutStatus({
        reference: record.reference,
        status: localStatus(transaction.status),
        providerTransactionId: transaction.id,
      }).catch((error) => logger.warn({ reference: record.reference, error }, "Could not update admin payout progress"));
    });
    payout.on("success", ({ transaction }) => {
      void updatePayoutStatus({
        reference: record.reference,
        status: "successful",
        providerTransactionId: transaction?.id,
      }).catch((error) => logger.warn({ reference: record.reference, error }, "Could not save successful admin payout"));
    });
    payout.on("failed", ({ transaction }) => {
      void updatePayoutStatus({
        reference: record.reference,
        status: "failed",
        providerTransactionId: transaction?.id,
      }).catch((error) => logger.warn({ reference: record.reference, error }, "Could not save failed admin payout"));
    });
    payout.on("cancelled", ({ transaction }) => {
      void updatePayoutStatus({
        reference: record.reference,
        status: "cancelled",
        providerTransactionId: transaction?.id,
      }).catch((error) => logger.warn({ reference: record.reference, error }, "Could not save cancelled admin payout"));
    });
    payout.on("error", () => {
      void updatePayoutStatus({
        reference: record.reference,
        status: "initiation_unknown",
      }).catch((error) => logger.warn({ reference: record.reference, error }, "Could not mark admin payout for reconciliation"));
    });
    await updatePayoutStatus({
      reference: record.reference,
      status: localStatus(payout.status),
    });
    const [saved] = await db.select().from(adminDisbursementsTable)
      .where(eq(adminDisbursementsTable.reference, record.reference)).limit(1);
    res.status(201).json(serializeRecord(saved ?? record));
  } catch (error) {
    logger.warn({ reference: record.reference }, "Admin payout initiation requires provider reconciliation");
    await updatePayoutStatus({ reference: record.reference, status: "initiation_unknown" });
    const [saved] = await db.select().from(adminDisbursementsTable)
      .where(eq(adminDisbursementsTable.reference, record.reference)).limit(1);
    res.status(202).json(serializeRecord(saved ?? record));
  }
});

export default router;
