import type { ReconciliationRecord } from "@satbasis/core";

export const makeReconciliationRecord = (
  overrides: Partial<ReconciliationRecord> = {},
): ReconciliationRecord => ({
  sourceId: "src_strike",
  checkedAt: 1_760_000_000_000,
  ledgerSats: 118_500,
  currentSats: 118_500,
  pendingSats: 0,
  reservedSats: 0,
  outgoingSats: 0,
  availableSats: 118_500,
  stacks: [],
  exchangeDeposits: [],
  ...overrides,
});
