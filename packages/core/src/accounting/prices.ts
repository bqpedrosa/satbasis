import type { PricePoint, PriceSeries } from "../contract";
import { isUsablePrice } from "../price";

export type PriceReference = {
  timestamp: number;
  ageMs: number;
};

export const usablePrices = (points: readonly PricePoint[]): PricePoint[] =>
  points
    .filter(
      (point) => isUsablePrice(point.price) && Number.isFinite(point.price),
    )
    .sort((left, right) => left.timestamp - right.timestamp);

export const headPrice = (prices: readonly PricePoint[]): PricePoint | null =>
  prices.at(-1) ?? null;

export const priceAtOrBefore = (
  prices: readonly PricePoint[],
  timestamp: number,
): PricePoint | null => {
  let low = 0;
  let high = prices.length;

  while (low < high) {
    const middle = (low + high) >>> 1;
    const point = prices[middle] as PricePoint;

    if (point.timestamp <= timestamp) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low === 0 ? null : (prices[low - 1] as PricePoint);
};

export const referenceTime = (
  prices: PriceSeries,
  now: number,
): PriceReference | null => {
  const head = headPrice(usablePrices(prices.points));

  if (head === null) {
    return null;
  }

  return {
    timestamp: head.timestamp,
    ageMs: Math.max(0, now - head.timestamp),
  };
};
