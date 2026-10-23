import assert from "node:assert/strict";
import test from "node:test";
import { canDownloadWithPlan, downloadLimitForUser } from "../src/lib/subscription-entitlements";

test("download access follows the pass duration and source", () => {
  assert.equal(canDownloadWithPlan("4hours"), false);
  assert.equal(canDownloadWithPlan("1day"), false);
  assert.equal(canDownloadWithPlan("3days"), true);

  assert.equal(downloadLimitForUser({ subscriptionPlan: "3days", subscriptionSource: "purchase" }), 10);
  assert.equal(downloadLimitForUser({ subscriptionPlan: "1week", subscriptionSource: "purchase" }), 20);
  assert.equal(downloadLimitForUser({ subscriptionPlan: "3weeks", subscriptionSource: "purchase" }), 20);
  assert.equal(downloadLimitForUser({ subscriptionPlan: "1month", subscriptionSource: "purchase" }), null);
  assert.equal(downloadLimitForUser({ subscriptionPlan: "1year", subscriptionSource: "purchase" }), null);
  assert.equal(downloadLimitForUser({ subscriptionPlan: "lifetime", subscriptionSource: "purchase" }), null);
  assert.equal(downloadLimitForUser({ subscriptionPlan: "1month", subscriptionSource: "admin_grant" }), 2);
});
