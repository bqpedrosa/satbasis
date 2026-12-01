import { computeLots, FIFO_LOT_STRATEGY } from "../accounting";
import type { LedgerEvent } from "../contract";
import type { TransferGroup } from "../ledger";
import { parseSats, type StrikeBalanceRow, type StrikeStack } from "../strike";

export type BalanceStack = {
  name: string;
  sats: number;
};

export type BalanceComparison =
  | { ok: false; reason: "unusable" }
  | {
      ok: true;
      currentSats: number;
      pendingSats: number;
      reservedSats: number;
      outgoingSats: number;
      availableSats: number;
      stacks: BalanceStack[];
      exchangeSats: number;
      ledgerSats: number;
      differenceSats: number;
    };

const UNUSABLE: BalanceComparison = { ok: false, reason: "unusable" };

type BalanceFigures = {
  currentSats: number;
  pendingSats: number;
  reservedSats: number;
  outgoingSats: number;
  availableSats: number;
};

const figuresOf = (row: StrikeBalanceRow): BalanceFigures | null => {
  const currentSats = parseSats(row.current);
  const pendingSats = parseSats(row.pending);
  const reservedSats = parseSats(row.reserved);
  const outgoingSats = parseSats(row.outgoing);
  const availableSats = parseSats(row.available);

  if (
    currentSats === null ||
    pendingSats === null ||
    reservedSats === null ||
    outgoingSats === null ||
    availableSats === null
  ) {
    return null;
  }

  return {
    currentSats,
    pendingSats,
    reservedSats,
    outgoingSats,
    availableSats,
  };
};

const stacksOf = (stacks: readonly StrikeStack[]): BalanceStack[] | null => {
  const parsed: BalanceStack[] = [];

  for (const stack of stacks) {
    const sats = parseSats(stack.amount);

    if (typeof stack.name !== "string" || sats === null) {
      return null;
    }

    parsed.push({ name: stack.name, sats });
  }

  return parsed;
};

export const ledgerSatsOf = (
  events: readonly LedgerEvent[],
  groups: readonly TransferGroup[],
  sourceId: string,
): number =>
  computeLots(events, FIFO_LOT_STRATEGY, groups)
    .lots.filter((lot) => lot.sourceId === sourceId && lot.satsRemaining > 0)
    .reduce((sum, lot) => sum + lot.satsRemaining, 0);

export const compareBalances = ({
  balances,
  events,
  groups,
  sourceId,
}: {
  balances: readonly StrikeBalanceRow[];
  events: readonly LedgerEvent[];
  groups: readonly TransferGroup[];
  sourceId: string;
}): BalanceComparison => {
  const btcRows = balances.filter((row) => row.currency === "BTC");

  if (btcRows.length > 1) {
    return UNUSABLE;
  }

  const ledgerSats = ledgerSatsOf(events, groups, sourceId);
  const row = btcRows[0];

  if (row === undefined) {
    return {
      ok: true,
      currentSats: 0,
      pendingSats: 0,
      reservedSats: 0,
      outgoingSats: 0,
      availableSats: 0,
      stacks: [],
      exchangeSats: 0,
      ledgerSats,
      differenceSats: ledgerSats,
    };
  }

  const figures = figuresOf(row);
  const stacks = stacksOf(row.stacks ?? []);

  if (figures === null || stacks === null) {
    return UNUSABLE;
  }

  const stackTotalSats = stacks.reduce((sum, stack) => sum + stack.sats, 0);
  const exchangeSats = figures.currentSats + stackTotalSats;

  return {
    ok: true,
    ...figures,
    stacks,
    exchangeSats,
    ledgerSats,
    differenceSats: ledgerSats - exchangeSats,
  };
};
