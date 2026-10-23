import type { Lot } from "./lots";
import type { LotStrategy } from "./strategy";

export type LotDraw = {
  lot: Lot;
  satsBefore: number;
  basisBefore: number | null;
  sats: number;
  basis: number | null;
};

export type LotDrawResult = {
  draws: LotDraw[];
  unbackedSats: number;
};

export const allocateBasis = (
  basis: number | null,
  sats: number,
  take: number,
): number | null => {
  if (basis === null) {
    return null;
  }

  if (take >= sats) {
    return basis;
  }

  return Number((BigInt(basis) * BigInt(take)) / BigInt(sats));
};

export const drawLots = (
  lots: readonly Lot[],
  quantity: number,
  strategy: LotStrategy,
): LotDrawResult => {
  const draws: LotDraw[] = [];
  let outstanding = quantity;

  for (const lot of strategy.select(lots)) {
    if (outstanding <= 0) {
      break;
    }

    const sats = Math.min(lot.satsRemaining, outstanding);

    if (sats <= 0) {
      continue;
    }

    const basis = allocateBasis(lot.basisMinor, lot.satsRemaining, sats);

    draws.push({
      lot,
      satsBefore: lot.satsRemaining,
      basisBefore: lot.basisMinor,
      sats,
      basis,
    });

    lot.satsRemaining -= sats;

    if (lot.basisMinor !== null && basis !== null) {
      lot.basisMinor -= basis;
    }

    outstanding -= sats;
  }

  return { draws, unbackedSats: outstanding };
};

export const openLotsOnly = (lots: readonly Lot[]): Lot[] =>
  lots.filter((lot) => lot.satsRemaining > 0);
