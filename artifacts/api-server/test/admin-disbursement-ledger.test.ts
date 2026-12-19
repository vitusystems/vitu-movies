import assert from "node:assert/strict";
import test from "node:test";
import { calculateDisbursementLedger } from "../src/lib/admin-disbursement-ledger";

test("ledger subtracts completed and reserved payouts from confirmed collections", () => {
  assert.deepEqual(calculateDisbursementLedger({
    collectedUgx: 1_000_000,
    completedDisbursementsUgx: 250_000,
    reservedDisbursementsUgx: 125_000,
  }), {
    collectedUgx: 1_000_000,
    disbursedUgx: 250_000,
    reservedUgx: 125_000,
    availableUgx: 625_000,
  });
});

test("ledger never exposes a negative balance", () => {
  assert.deepEqual(calculateDisbursementLedger({
    collectedUgx: 10_000,
    completedDisbursementsUgx: 20_000,
    reservedDisbursementsUgx: 5_000,
  }), {
    collectedUgx: 10_000,
    disbursedUgx: 20_000,
    reservedUgx: 5_000,
    availableUgx: 0,
  });
});

test("ledger ignores negative and fractional input totals", () => {
  assert.deepEqual(calculateDisbursementLedger({
    collectedUgx: 10_000.9,
    completedDisbursementsUgx: -5,
    reservedDisbursementsUgx: 1_000.8,
  }), {
    collectedUgx: 10_000,
    disbursedUgx: 0,
    reservedUgx: 1_000,
    availableUgx: 9_000,
  });
});
