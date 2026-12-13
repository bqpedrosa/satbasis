import type { Currency, FxPoint, FxSeries } from "../contract";

export const FX_RATE_SCALE = 1_000_000;

export type FxFactor = {
  numerator: number;
  denominator: number;
};

export const usableFxPoints = (points: readonly FxPoint[]): FxPoint[] =>
  points
    .filter((point) => Number.isFinite(point.rate) && point.rate > 0)
    .sort((left, right) => left.timestamp - right.timestamp);

export const headFxPoint = (points: readonly FxPoint[]): FxPoint | null =>
  points.at(-1) ?? null;

export const fxPointAtOrBefore = (
  points: readonly FxPoint[],
  timestamp: number,
): FxPoint | null => {
  let low = 0;
  let high = points.length;

  while (low < high) {
    const middle = (low + high) >>> 1;
    const point = points[middle] as FxPoint;

    if (point.timestamp <= timestamp) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low === 0 ? null : (points[low - 1] as FxPoint);
};

export const fxFactorForRate = (
  rate: number,
  fx: FxSeries,
  recordedCurrency: string,
  displayCurrency: Currency,
): FxFactor | null => {
  if (recordedCurrency === displayCurrency) {
    return { numerator: 1, denominator: 1 };
  }

  const quantisedRate = Math.round(rate * FX_RATE_SCALE);

  if (
    recordedCurrency === fx.baseCurrency &&
    displayCurrency === fx.quoteCurrency
  ) {
    return { numerator: quantisedRate, denominator: FX_RATE_SCALE };
  }

  if (
    recordedCurrency === fx.quoteCurrency &&
    displayCurrency === fx.baseCurrency
  ) {
    return { numerator: FX_RATE_SCALE, denominator: quantisedRate };
  }

  return null;
};
