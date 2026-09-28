import type { PricePoint, PriceSeries } from "../contract";
import {
  type Change,
  computeChangeFromValues,
  downsampleLttb,
  filterByRange,
  MAX_CHART_POINTS,
  type RangeValue,
} from "../range";
import { isUsablePrice } from "./price";

export type PriceChange = Change;

export const filterPointsByRange = (
  points: readonly PricePoint[],
  range: RangeValue,
  now: number,
): PricePoint[] => filterByRange(points, range, now);

export const computeChange = (
  points: readonly PricePoint[],
): PriceChange | null => {
  const values = points.map((point) => point.price).filter(isUsablePrice);

  return computeChangeFromValues(values);
};

export type RangeView = {
  points: PricePoint[];
  change: PriceChange | null;
};

export const downsamplePricePointsLttb = (
  points: readonly PricePoint[],
  maxPoints: number = MAX_CHART_POINTS,
): PricePoint[] =>
  downsampleLttb(
    points,
    (point) => point.timestamp,
    (point) => point.price,
    maxPoints,
  );

export const buildRangeView = (
  series: PriceSeries,
  range: RangeValue,
  now: number,
): RangeView => {
  const points = filterPointsByRange(series.points, range, now);

  return { points, change: computeChange(points) };
};
