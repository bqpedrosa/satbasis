import { z } from "zod";
import type { LedgerEvent } from "../contract";
import type { TransferGroup } from "../ledger";
import type { StrikeBalanceRow, StrikeDepositItem } from "../strike";
import { compareBalances } from "./compare-balances";
import {
  completedDepositEntries,
  exchangeDepositSchema,
} from "./compare-deposits";

export const reconciliationStackSchema = z.object({
  name: z.string(),
  sats: z.number().int(),
});

export const reconciliationRecordSchema = z.object({
  sourceId: z.string().min(1),
  checkedAt: z.number().int(),
  ledgerSats: z.number().int(),
  currentSats: z.number().int(),
  pendingSats: z.number().int(),
  reservedSats: z.number().int(),
  outgoingSats: z.number().int(),
  availableSats: z.number().int(),
  stacks: z.array(reconciliationStackSchema),
  exchangeDeposits: z.array(exchangeDepositSchema),
});

export type ReconciliationStack = z.infer<typeof reconciliationStackSchema>;

export type ReconciliationRecord = z.infer<typeof reconciliationRecordSchema>;

export type ReconciliationBuild =
  | { ok: false; reason: "unusable" }
  | { ok: true; record: ReconciliationRecord };

export const buildReconciliationRecord = ({
  sourceId,
  checkedAt,
  balances,
  deposits,
  events,
  groups,
}: {
  sourceId: string;
  checkedAt: number;
  balances: readonly StrikeBalanceRow[];
  deposits: readonly StrikeDepositItem[];
  events: readonly LedgerEvent[];
  groups: readonly TransferGroup[];
}): ReconciliationBuild => {
  const comparison = compareBalances({ balances, events, groups, sourceId });

  if (!comparison.ok) {
    return { ok: false, reason: "unusable" };
  }

  return {
    ok: true,
    record: reconciliationRecordSchema.parse({
      sourceId,
      checkedAt,
      ledgerSats: comparison.ledgerSats,
      currentSats: comparison.currentSats,
      pendingSats: comparison.pendingSats,
      reservedSats: comparison.reservedSats,
      outgoingSats: comparison.outgoingSats,
      availableSats: comparison.availableSats,
      stacks: comparison.stacks,
      exchangeDeposits: completedDepositEntries(deposits),
    }),
  };
};
