import assert from "node:assert/strict";
import test from "node:test";
import { SetUserModerationResponse } from "@workspace/api-zod";
import { formatAdminUser } from "../src/lib/admin-user-response";

test("admin user formatter returns every field required by moderation responses", () => {
  const createdAt = new Date("2026-01-01T00:00:00.000Z");
  const moderationUpdatedAt = new Date("2026-01-02T00:00:00.000Z");
  const response = formatAdminUser({
    id: 42,
    phone: null,
    name: "Vitu Viewer",
    email: "viewer@example.com",
    avatarUrl: null,
    isSubscribed: false,
    subscriptionPlan: null,
    subscriptionExpiresAt: null,
    moderationStatus: "suspended",
    moderationReason: "Test suspension reason",
    moderationUpdatedAt,
    clerkUserId: "user_test_42",
    requiresAndroidAppInstall: true,
    createdAt,
    lastSeenAt: null,
  });

  assert.equal(SetUserModerationResponse.parse(response).requiresAndroidAppInstall, true);
});
