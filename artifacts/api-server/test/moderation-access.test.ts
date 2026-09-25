import assert from "node:assert/strict";
import test from "node:test";
import { canAccessWhileRestricted, isUserAccessRestricted } from "../src/lib/moderation-access";

test("warnings do not block access, but suspension and ban do", () => {
  assert.equal(isUserAccessRestricted("active"), false);
  assert.equal(isUserAccessRestricted("warned"), false);
  assert.equal(isUserAccessRestricted("suspended"), true);
  assert.equal(isUserAccessRestricted("banned"), true);
});

test("restricted users can read their account status and log out only", () => {
  assert.equal(canAccessWhileRestricted("GET", "/users/me"), true);
  assert.equal(canAccessWhileRestricted("POST", "/users/me/devices/current/logout"), true);
  assert.equal(canAccessWhileRestricted("PUT", "/users/me"), false);
  assert.equal(canAccessWhileRestricted("GET", "/movies"), false);
  assert.equal(canAccessWhileRestricted("POST", "/payments/marzpay/webhook"), false);
});