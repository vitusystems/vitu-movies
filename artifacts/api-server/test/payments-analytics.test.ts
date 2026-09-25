import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import test from "node:test";
import express from "express";
import { inArray } from "drizzle-orm";
import { db, pool, paymentRequestsTable } from "@workspace/db";
import { issueAdminToken, revokeAdminToken } from "../src/lib/admin-auth";
import paymentsRouter from "../src/routes/payments";

const ranges = ["week", "month", "quarter", "year"] as const;
type AnalyticsRange = typeof ranges[number];

interface AnalyticsResponse {
  range: AnalyticsRange;
  summary: {
    paidCount: number;
    paidAmountUgx: number;
    pendingCount: number;
    pendingAmountUgx: number;
    failedCount: number;
    failedAmountUgx: number;
  };
  trend: { date: string; amountUgx: number; paymentCount: number }[];
  byPlan: { planLabel: string; amountUgx: number; paymentCount: number }[];
}

test("authorized payment analytics returns correct buckets and totals for every range", async (t) => {
  const app = express();
  app.use("/api/payments", paymentsRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = server.address();
  assert.ok(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}/api/payments/analytics`;
  const { token } = issueAdminToken();
  const fixtureId = randomUUID();
  const planLabel = `Analytics regression ${fixtureId}`;
  const transactionRefs = [0, 1, 2, 3, 4].map((index) => `${fixtureId}-${index}`);

  t.after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    revokeAdminToken(token);
    await pool.end();
  });

  const getAnalytics = async (range: AnalyticsRange, adminToken?: string) => {
    const response = await fetch(`${baseUrl}?range=${range}`, {
      headers: adminToken ? { "x-admin-token": adminToken } : undefined,
    });
    const body = await response.json();
    return { status: response.status, body: body as AnalyticsResponse };
  };

  assert.equal((await getAnalytics("week")).status, 401, "analytics stays admin-only");

  const baseline = new Map<AnalyticsRange, AnalyticsResponse>();
  for (const range of ranges) {
    const response = await getAnalytics(range, token);
    assert.equal(response.status, 200, `the ${range} range should succeed`);
    baseline.set(range, response.body);
  }

  const createdAtDaysAgo = (daysAgo: number) => {
    const date = new Date();
    date.setUTCHours(12, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - daysAgo);
    return date;
  };
  const fixtures = [
    { status: "paid", priceUgx: 10_101, daysAgo: 0 },
    { status: "approved", priceUgx: 20_202, daysAgo: 40 },
    { status: "paid", priceUgx: 30_303, daysAgo: 120 },
    { status: "pending", priceUgx: 40_404, daysAgo: 0 },
    { status: "failed", priceUgx: 50_505, daysAgo: 0 },
  ] as const;

  try {
    await db.insert(paymentRequestsTable).values(fixtures.map((fixture, index) => ({
      clerkUserId: `analytics-test-${fixtureId}`,
      userEmail: "analytics-test@example.invalid",
      userName: "Analytics Regression Test",
      planId: 1,
      planLabel,
      priceUgx: fixture.priceUgx,
      transactionRef: transactionRefs[index],
      status: fixture.status,
      createdAt: createdAtDaysAgo(fixture.daysAgo),
      updatedAt: createdAtDaysAgo(fixture.daysAgo),
    })));

    for (const range of ranges) {
      const response = await getAnalytics(range, token);
      assert.equal(response.status, 200, `the ${range} range should succeed`);
      const actual = response.body;
      const before = baseline.get(range)!;
      const expectedTrendLength = { week: 7, month: 30, quarter: 90, year: 12 }[range];
      assert.equal(actual.trend.length, expectedTrendLength, `${range} should return every bucket`);
      assert.equal(actual.range, range);

      assert.equal(actual.summary.paidCount - before.summary.paidCount, 3);
      assert.equal(actual.summary.paidAmountUgx - before.summary.paidAmountUgx, 60_606);
      assert.equal(actual.summary.pendingCount - before.summary.pendingCount, 1);
      assert.equal(actual.summary.pendingAmountUgx - before.summary.pendingAmountUgx, 40_404);
      assert.equal(actual.summary.failedCount - before.summary.failedCount, 1);
      assert.equal(actual.summary.failedAmountUgx - before.summary.failedAmountUgx, 50_505);

      const rangeDays = { week: 6, month: 29, quarter: 89, year: 365 }[range];
      const expectedTrend = new Map<string, { amountUgx: number; paymentCount: number }>();
      for (const fixture of fixtures.slice(0, 3)) {
        if (fixture.daysAgo > rangeDays) continue;
        const date = createdAtDaysAgo(fixture.daysAgo);
        const bucket = range === "year"
          ? `${date.toISOString().slice(0, 7)}-01`
          : date.toISOString().slice(0, 10);
        const previous = expectedTrend.get(bucket) ?? { amountUgx: 0, paymentCount: 0 };
        expectedTrend.set(bucket, {
          amountUgx: previous.amountUgx + fixture.priceUgx,
          paymentCount: previous.paymentCount + 1,
        });
      }

      const beforeTrend = new Map(before.trend.map((item) => [item.date, item]));
      for (const bucket of actual.trend) {
        const oldBucket = beforeTrend.get(bucket.date) ?? { amountUgx: 0, paymentCount: 0 };
        const expected = expectedTrend.get(bucket.date) ?? { amountUgx: 0, paymentCount: 0 };
        assert.equal(bucket.amountUgx - oldBucket.amountUgx, expected.amountUgx, `${range} amount for ${bucket.date}`);
        assert.equal(bucket.paymentCount - oldBucket.paymentCount, expected.paymentCount, `${range} count for ${bucket.date}`);
      }

      const fixturePlan = actual.byPlan.find((plan) => plan.planLabel === planLabel);
      assert.deepEqual(fixturePlan, {
        planLabel,
        amountUgx: 60_606,
        paymentCount: 3,
      });
    }
  } finally {
    await db.delete(paymentRequestsTable)
      .where(inArray(paymentRequestsTable.transactionRef, transactionRefs));
  }
});