import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { db, pool, usersTable } from "@workspace/db";
import { getAnalytics } from "../src/lib/analytics";

test("new subscriber totals use subscription start dates, not future expiries", async (t) => {
  const clerkUserId = `analytics-regression-${randomUUID()}`;
  const now = new Date();
  const subscriptionStartedAt = new Date(now.getTime() - 60 * 60 * 1000);
  const subscriptionExpiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const before = await getAnalytics("week");

  t.after(async () => {
    await db.delete(usersTable).where(eq(usersTable.clerkUserId, clerkUserId));
    await pool.end();
  });

  await db.insert(usersTable).values({
    clerkUserId,
    name: "Analytics regression fixture",
    isSubscribed: true,
    subscriptionPlan: "1week",
    subscriptionStartedAt,
    subscriptionExpiresAt,
  });

  const after = await getAnalytics("week");
  assert.equal(after.totals.newSubscribers - before.totals.newSubscribers, 1);
  assert.ok(after.buckets.some((bucket) => bucket.newSubscribers === 1));
});
