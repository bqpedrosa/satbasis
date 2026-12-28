import {
  type Currency,
  type FxPoint,
  type FxSeries,
  type PricePoint,
  type PriceSeries,
  SUPPORTED_CURRENCIES,
} from "../contract";
import { allocateBasis } from "./consume";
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

export type CarriedBasisSlice = {
  acquisitionEventId: string;
  acquiredAt: number;
  sats: number;
  basis: number;
};

export type CarriedCandidateBasis = {
  coveredSats: number;
  slices: readonly CarriedBasisSlice[];
  fallbackSats: number;
};

export type ResolveEstimatedBasisOptions = {
  fx?: FxSeries;
  currencyByEventId?: ReadonlyMap<string, string>;
  carriedByCandidate?: ReadonlyMap<string, CarriedCandidateBasis>;
};

const emptyCoverage = (): BasisCoverage => ({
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

const convertRecordedBasis = (
  basisMinor: number,
  acquiredAt: number,
  recordedCurrency: string | null,
  displayCurrency: Currency,
  fx: FxSeries | undefined,
  fxPoints: readonly FxPoint[],
): number | null => {
  if (recordedCurrency === null) {
    return null;
  }

  if (recordedCurrency === displayCurrency) {
    return basisMinor;
  }

  if (basisMinor === 0 && isSupportedCurrency(recordedCurrency)) {
    return 0;
  }

  if (fx === undefined) {
    return null;
  }

  const point = fxPointAtOrBefore(fxPoints, acquiredAt);
  const factor =
    point === null
      ? null
      : fxFactorForRate(point.rate, fx, recordedCurrency, displayCurrency);

  return factor === null
    ? null
    : convertMinorByFx(basisMinor, factor.numerator, factor.denominator);
};

type ScaledCarried = {
  slices: CarriedBasisSlice[];
  fallbackSats: number;
};

const scaleCarried = (
  carried: CarriedCandidateBasis,
  satsRemaining: number,
): ScaledCarried => {
  if (satsRemaining === carried.coveredSats) {
    return {
      slices: [...carried.slices],
      fallbackSats: carried.fallbackSats,
    };
  }

  if (satsRemaining > carried.coveredSats) {
    return {
      slices: [...carried.slices],
      fallbackSats: carried.fallbackSats + satsRemaining - carried.coveredSats,
    };
  }

  if (carried.slices.length === 0) {
    return { slices: [], fallbackSats: satsRemaining };
  }

  const coveredSats = carried.coveredSats;
  const totalPortions =
    carried.slices.length + (carried.fallbackSats > 0 ? 1 : 0);
  let assigned = 0;
  let portionIndex = 0;
  const slices: CarriedBasisSlice[] = [];

  for (const slice of carried.slices) {
    portionIndex += 1;
    const sats =
      portionIndex === totalPortions
        ? satsRemaining - assigned
        : (allocateBasis(slice.sats, coveredSats, satsRemaining) ?? 0);
    assigned += sats;

    if (sats > 0) {
      slices.push({
        ...slice,
        sats,
        basis: allocateBasis(slice.basis, slice.sats, sats) ?? 0,
      });
    }
  }

  return {
    slices,
    fallbackSats: carried.fallbackSats > 0 ? satsRemaining - assigned : 0,
  };
};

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
      const carried = options?.carriedByCandidate?.get(lot.acquisitionEventId);

      if (carried === undefined) {
        basis = estimateBasisAt(
          lot.satsRemaining,
          lot.acquiredAt,
          points,
          prices.currency,
        );
      } else {
        const scaled = scaleCarried(carried, lot.satsRemaining);
        let totalBasisMinor = 0;
        let isUnknown = false;

        for (const slice of scaled.slices) {
          const sliceCurrency =
            options?.currencyByEventId === undefined
              ? prices.currency
              : (options.currencyByEventId.get(slice.acquisitionEventId) ??
                null);
          const converted = convertRecordedBasis(
            slice.basis,
            slice.acquiredAt,
            sliceCurrency,
            prices.currency,
            options?.fx,
            fxPoints,
          );

          if (converted === null) {
            isUnknown = true;
            break;
          }

          totalBasisMinor += converted;
        }

        if (!isUnknown && scaled.fallbackSats > 0) {
          const fallback = estimateBasisAt(
            scaled.fallbackSats,
            lot.acquiredAt,
            points,
            prices.currency,
          );

          if (fallback.kind === "estimated") {
            totalBasisMinor += fallback.basisMinor;
          } else {
            isUnknown = true;
          }
        }

        basis = isUnknown
          ? { kind: "unknown" }
          : { kind: "estimated", basisMinor: totalBasisMinor };
      }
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
      const converted = convertRecordedBasis(
        lot.basisMinor,
        lot.acquiredAt,
        recordedCurrency,
        prices.currency,
        options?.fx,
        fxPoints,
      );

      basis =
        converted === null
          ? { kind: "unknown" }
          : { kind: "known", basisMinor: converted };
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
