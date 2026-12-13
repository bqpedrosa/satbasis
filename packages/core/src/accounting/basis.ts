import {
  type Currency,
  type FxSeries,
  type PricePoint,
  type PriceSeries,
  SUPPORTED_CURRENCIES,
} from "../contract";
import { fxFactorForRate, fxPointAtOrBefore, usableFxPoints } from "./fx";
import type { Lots } from "./lots";
import { convertMinorByFx, rateMinorOf, valueMinorOf } from "./money";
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
  recordedBasisMinor: number | null;
  recordedCurrency: string | null;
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

export type ResolveEstimatedBasisOptions = {
  fx?: FxSeries;
  currencyByEventId?: ReadonlyMap<string, string>;
};

export const emptyCoverage = (): BasisCoverage => ({
  knownSats: 0,
  estimatedSats: 0,
  unknownSats: 0,
  knownBasisMinor: 0,
  estimatedBasisMinor: 0,
});

export const estimateBasisAt = (
  sats: number,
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
    basisMinor: valueMinorOf(sats, rateMinorOf(point.price, currency)),
  };
};

const isSupportedCurrency = (currency: string): boolean =>
  SUPPORTED_CURRENCIES.some((supported) => supported === currency);

export const resolveEstimatedBasis = (
  lots: Lots,
  prices: PriceSeries,
  options?: ResolveEstimatedBasisOptions,
): ResolvedBasis => {
  const points = usablePrices(prices.points);
  const fxPoints =
    options?.fx === undefined ? [] : usableFxPoints(options.fx.points);
  const coverage = emptyCoverage();
  const resolved: ResolvedLot[] = [];

  for (const lot of lots.lots) {
    let basis: ResolvedLotBasis;
    let recordedBasisMinor: number | null = null;
    let recordedCurrency: string | null = null;

    if (lot.basisMinor === null) {
      basis = estimateBasisAt(
        lot.satsRemaining,
        lot.acquiredAt,
        points,
        prices.currency,
      );
    } else if (lot.basisProvenance === "estimated") {
      basis = { kind: "estimated", basisMinor: lot.basisMinor };
    } else {
      recordedBasisMinor = lot.basisMinor;
      const lookupCurrency = options?.currencyByEventId?.get(
        lot.acquisitionEventId,
      );
      recordedCurrency =
        lookupCurrency ??
        (options?.currencyByEventId === undefined ? prices.currency : null);

      if (recordedCurrency === null) {
        basis = { kind: "unknown" };
      } else if (recordedCurrency === prices.currency) {
        basis = { kind: "known", basisMinor: lot.basisMinor };
      } else if (
        lot.basisMinor === 0 &&
        isSupportedCurrency(recordedCurrency)
      ) {
        basis = { kind: "known", basisMinor: 0 };
      } else if (options?.fx === undefined) {
        basis = { kind: "unknown" };
      } else {
        const point = fxPointAtOrBefore(fxPoints, lot.acquiredAt);
        const factor =
          point === null
            ? null
            : fxFactorForRate(
                point.rate,
                options.fx,
                recordedCurrency,
                prices.currency,
              );

        basis =
          factor === null
            ? { kind: "unknown" }
            : {
                kind: "known",
                basisMinor: convertMinorByFx(
                  lot.basisMinor,
                  factor.numerator,
                  factor.denominator,
                ),
              };
      }
    }

    resolved.push({
      acquisitionEventId: lot.acquisitionEventId,
      acquiredAt: lot.acquiredAt,
      satsRemaining: lot.satsRemaining,
      basis,
      recordedBasisMinor,
      recordedCurrency,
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
