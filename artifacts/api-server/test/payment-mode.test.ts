import assert from "node:assert/strict";
import test from "node:test";
import { isSandboxMarzPayMode } from "../src/routes/payments";

test("sandbox MarzPay collections are not treated as live mobile-money requests", () => {
  assert.equal(isSandboxMarzPayMode(" sandbox "), true);
  assert.equal(isSandboxMarzPayMode("SANDBOX"), true);
  assert.equal(isSandboxMarzPayMode("live"), false);
  assert.equal(isSandboxMarzPayMode("mtnuganda"), false);
  assert.equal(isSandboxMarzPayMode(null), false);
});