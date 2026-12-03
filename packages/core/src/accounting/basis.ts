import type { Currency, PricePoint, PriceSeries } from "../contract";
import type { Lots } from "./lots";
import { rateMinorOf, valueMinorOf } from "./money";
import { priceAtOrBefore, usablePrices } from "./prices";

export type ResolvedLotBasis =
  | { kind: "known"; basisMinor: number }
  | { kind: "estimated"; basisMinor: number }
  | { kind: "unknown" };

export type ResolvedLot = {
  acquisitionEventId: string;
  acquiredAt: number;
  satsRemaining: number;
  basis: ResolvedLotBasis;
};

export type BasisCoverage = {
  knownSats: number;
  estimatedSats: number;
  unknownSats: number;
  knownBasisMinor: number;
  estimatedBasisMinor: number;
};

export type ResolvedBasis = {
  lots: ResolvedLot[];
  coverage: BasisCoverage;
};

export const emptyCoverage = (): BasisCoverage => ({
  knownSats: 0,
  estimatedSats: 0,
  unknownSats: 0,
  knownBasisMinor: 0,
  estimatedBasisMinor: 0,
});

const estimateFor = (
  satsRemaining: number,
  acquiredAt: number,
  prices: readonly PricePoint[],
  currency: Currency,
): ResolvedLotBasis => {
  const point = priceAtOrBefore(prices, acquiredAt);

  if (point === null) {
    return { kind: "unknown" };
  }

  return {
    kind: "estimated",
    basisMinor: valueMinorOf(satsRemaining, rateMinorOf(point.price, currency)),
  };
};

export const resolveEstimatedBasis = (
  lots: Lots,
  prices: PriceSeries,
): ResolvedBasis => {
  const points = usablePrices(prices.points);
  const coverage = emptyCoverage();
  const resolved: ResolvedLot[] = [];

  for (const lot of lots.lots) {
    const basis =
      lot.basisMinor === null
        ? estimateFor(
            lot.satsRemaining,
            lot.acquiredAt,
            points,
            prices.currency,
          )
        : lot.basisProvenance === "estimated"
          ? { kind: "estimated" as const, basisMinor: lot.basisMinor }
          : { kind: "known" as const, basisMinor: lot.basisMinor };

    resolved.push({
      acquisitionEventId: lot.acquisitionEventId,
      acquiredAt: lot.acquiredAt,
      satsRemaining: lot.satsRemaining,
      basis,
    });

    if (basis.kind === "known") {
      coverage.knownSats += lot.satsRemaining;
      coverage.knownBasisMinor += basis.basisMinor;
    } else if (basis.kind === "estimated") {
      coverage.estimatedSats += lot.satsRemaining;
      coverage.estimatedBasisMinor += basis.basisMinor;
    } else {
      coverage.unknownSats += lot.satsRemaining;
    }
  }

  return { lots: resolved, coverage };
};
