import assert from "node:assert/strict";
import test from "node:test";
import { canDownloadWithPlan, downloadLimitForUser } from "../src/lib/subscription-entitlements";

test("every active plan, including admin grants, has unlimited downloads", () => {
  for (const plan of ["4hours", "1day", "3days", "1week", "3weeks", "1month", "1year", "lifetime"]) {
    assert.equal(canDownloadWithPlan(plan), true, `${plan} should allow downloads`);
    for (const subscriptionSource of ["purchase", "admin_grant", "referral"]) {
      assert.equal(
        downloadLimitForUser({ subscriptionPlan: plan, subscriptionSource }),
        null,
        `${plan} with ${subscriptionSource} source should have no title cap`,
      );
    }
  }

  assert.equal(downloadLimitForUser({ subscriptionPlan: null, subscriptionSource: "purchase" }), 0);
});
