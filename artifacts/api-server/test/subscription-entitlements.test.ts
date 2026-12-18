import assert from "node:assert/strict";
import test from "node:test";
import { canDownloadWithPlan, downloadLimitForUser } from "../src/lib/subscription-entitlements";

test("offline downloads start with the 3-day plan, including granted plans", () => {
  for (const plan of ["3days", "1week", "3weeks", "1month", "1year", "lifetime"]) {
    assert.equal(canDownloadWithPlan(plan), true, `${plan} should allow downloads`);
    for (const subscriptionSource of ["purchase", "admin_grant", "referral"]) {
      assert.equal(
        downloadLimitForUser({ subscriptionPlan: plan, subscriptionSource }),
        null,
        `${plan} with ${subscriptionSource} source should have no title cap`,
      );
    }
  }

  for (const plan of ["4hours", "1day", null]) {
    assert.equal(canDownloadWithPlan(plan), false, `${plan} should not allow offline downloads`);
    assert.equal(
      downloadLimitForUser({ subscriptionPlan: plan, subscriptionSource: "purchase" }),
      0,
      `${plan} should report no downloads`,
    );
  }

  assert.equal(downloadLimitForUser({ subscriptionPlan: null, subscriptionSource: "purchase" }), 0);
});
