import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateVjPayout,
  payoutFromVjWatchSeconds,
  VJ_PAYOUT_INTERVAL_SECONDS,
  VJ_PAYOUT_RATE_UGX,
} from "../src/lib/vj-earnings";
import { canEarnVjWatchHours } from "../src/lib/subscription-entitlements";

test("pays UGX 120,000 for each completed 1,000 pooled VJ watch hours", () => {
  assert.equal(payoutFromVjWatchSeconds(0), 0);
  assert.equal(payoutFromVjWatchSeconds(VJ_PAYOUT_INTERVAL_SECONDS - 1), 0);
  assert.equal(payoutFromVjWatchSeconds(VJ_PAYOUT_INTERVAL_SECONDS), VJ_PAYOUT_RATE_UGX);
  assert.equal(payoutFromVjWatchSeconds(VJ_PAYOUT_INTERVAL_SECONDS * 2 + 3599), VJ_PAYOUT_RATE_UGX * 2);
});

test("pools incomplete hours from different videos before applying the payout threshold", () => {
  const halfThreshold = VJ_PAYOUT_INTERVAL_SECONDS / 2;
  const payout = calculateVjPayout([halfThreshold, halfThreshold]);

  assert.equal(payout.watchSeconds, VJ_PAYOUT_INTERVAL_SECONDS);
  assert.equal(payout.earningsUgx, VJ_PAYOUT_RATE_UGX);
});

test("does not apply the payout threshold separately to each video", () => {
  const payout = calculateVjPayout([
    VJ_PAYOUT_INTERVAL_SECONDS - 1,
    VJ_PAYOUT_INTERVAL_SECONDS - 1,
  ]);

  assert.equal(payout.earningsUgx, VJ_PAYOUT_RATE_UGX);
});

test("only active subscribers watching paid titles earn qualified watch time", () => {
  const start = new Date("2026-09-27T09:00:00.000Z");
  const end = new Date("2026-09-27T09:00:30.000Z");
  const activeSubscriber = {
    isSubscribed: true,
    subscriptionPlan: "1month",
    subscriptionExpiresAt: new Date("2026-10-01T00:00:00.000Z"),
  };

  assert.equal(canEarnVjWatchHours(false, activeSubscriber, start, end), true);
  assert.equal(canEarnVjWatchHours(true, activeSubscriber, start, end), false);
  assert.equal(canEarnVjWatchHours(false, { ...activeSubscriber, isSubscribed: false }, start, end), false);
  assert.equal(
    canEarnVjWatchHours(
      false,
      { ...activeSubscriber, subscriptionExpiresAt: new Date("2026-09-27T09:00:15.000Z") },
      start,
      end,
    ),
    false,
  );
});