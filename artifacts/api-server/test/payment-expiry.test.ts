import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { db, paymentRequestsTable } from "@workspace/db";
import { expirePaymentIfOverdue } from "../src/routes/payments";

test("an overdue payment is expired when provider status is unavailable", async () => {
  const transactionRef = randomUUID();
  const clerkUserId = `payment-expiry-${randomUUID()}`;

  const [payment] = await db
    .insert(paymentRequestsTable)
    .values({
      clerkUserId,
      userEmail: "expiry-test@example.invalid",
      userName: "Expiry Test",
      planId: 1,
      planLabel: "Expiry Test Plan",
      priceUgx: 1_000,
      transactionRef,
      paymentMethod: "Test",
      status: "pending",
      statusReason: "Waiting for Nylon Pay confirmation.",
      expiresAt: new Date(Date.now() - 1_000),
    })
    .returning();

  try {
    assert.equal(await expirePaymentIfOverdue(payment), true);

    const [stored] = await db
      .select()
      .from(paymentRequestsTable)
      .where(eq(paymentRequestsTable.id, payment.id))
      .limit(1);
    assert.equal(stored?.status, "expired");
    assert.match(stored?.statusReason ?? "", /stopped waiting after 2 minutes/i);
    assert.ok(stored?.expiresAt);
  } finally {
    await db.delete(paymentRequestsTable).where(eq(paymentRequestsTable.transactionRef, transactionRef));
  }
});