import assert from "node:assert/strict";
import test from "node:test";
import {
  payoutFromVideoWatchSeconds,
  VJ_PAYOUT_INTERVAL_SECONDS,
  VJ_PAYOUT_RATE_UGX,
} from "../src/lib/vj-earnings";

test("pays UGX 120,000 for each completed 1,000 watch hours on one video", () => {
  assert.equal(payoutFromVideoWatchSeconds(0), 0);
  assert.equal(payoutFromVideoWatchSeconds(VJ_PAYOUT_INTERVAL_SECONDS - 1), 0);
  assert.equal(payoutFromVideoWatchSeconds(VJ_PAYOUT_INTERVAL_SECONDS), VJ_PAYOUT_RATE_UGX);
  assert.equal(payoutFromVideoWatchSeconds(VJ_PAYOUT_INTERVAL_SECONDS * 2 + 3599), VJ_PAYOUT_RATE_UGX * 2);
});

test("keeps incomplete watch-hour balances separate for different videos", () => {
  const halfThreshold = VJ_PAYOUT_INTERVAL_SECONDS / 2;
  const twoVideoPayouts =
    payoutFromVideoWatchSeconds(halfThreshold)
    + payoutFromVideoWatchSeconds(halfThreshold);

  assert.equal(twoVideoPayouts, 0);
  assert.equal(payoutFromVideoWatchSeconds(halfThreshold * 2), VJ_PAYOUT_RATE_UGX);
});