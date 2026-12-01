import type { StrikeCsvDeposit } from "../contract";
import { compareDepositLines, type DepositLine } from "./compare-deposits";
import type { ReconciliationRecord } from "./record";

export type ReconciliationVisit = {
  stackTotalSats: number;
  exchangeTotalSats: number;
  differenceSats: number;
  deposits: DepositLine[];
};

export const readReconciliationVisit = (
  record: ReconciliationRecord,
  deposits: readonly StrikeCsvDeposit[],
): ReconciliationVisit => {
  const stackTotalSats = record.stacks.reduce(
    (sum, stack) => sum + stack.sats,
    0,
  );
  const exchangeTotalSats = record.currentSats + stackTotalSats;

  return {
    stackTotalSats,
    exchangeTotalSats,
    differenceSats: record.ledgerSats - exchangeTotalSats,
    deposits: compareDepositLines(record.exchangeDeposits, deposits),
  };
};
