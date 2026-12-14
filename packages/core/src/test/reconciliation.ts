import type { ReconciliationRecord } from "../reconciliation";

export const makeReconciliationRecord = (
  overrides: Partial<ReconciliationRecord> = {},
): ReconciliationRecord => ({
  sourceId: "src_eur",
  checkedAt: 4_500,
  ledgerSats: 150_000,
  currentSats: 100_000,
  pendingSats: 0,
  reservedSats: 0,
  outgoingSats: 0,
  availableSats: 100_000,
  stacks: [],
  exchangeDeposits: [],
  ...overrides,
});
