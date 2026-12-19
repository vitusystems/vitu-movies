export type DisbursementLedgerTotals = {
  collectedUgx: number;
  disbursedUgx: number;
  reservedUgx: number;
  availableUgx: number;
};

export function calculateDisbursementLedger(input: {
  collectedUgx: number;
  completedDisbursementsUgx: number;
  reservedDisbursementsUgx: number;
}): DisbursementLedgerTotals {
  const collectedUgx = Math.max(0, Math.trunc(input.collectedUgx));
  const disbursedUgx = Math.max(0, Math.trunc(input.completedDisbursementsUgx));
  const reservedUgx = Math.max(0, Math.trunc(input.reservedDisbursementsUgx));

  return {
    collectedUgx,
    disbursedUgx,
    reservedUgx,
    availableUgx: Math.max(0, collectedUgx - disbursedUgx - reservedUgx),
  };
}
