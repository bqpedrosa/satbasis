import type { PricePoint, PriceSeries } from "../contract";
import { isUsablePrice } from "./price";

export type RangeValue = "1D" | "1W" | "1M" | "1Y" | "ALL";

export const RANGE_OPTIONS = [
  "1D",
  "1W",
  "1M",
  "1Y",
  "ALL",
] as const satisfies readonly RangeValue[];

export const DEFAULT_RANGE: RangeValue = "ALL";

export const RANGE_PARAM = "range";

const DAY_MS = 86_400_000;

const RANGE_WINDOW_MS: Record<Exclude<RangeValue, "ALL">, number> = {
  "1D": DAY_MS,
  "1W": 7 * DAY_MS,
  "1M": 30 * DAY_MS,
  "1Y": 365 * DAY_MS,
};

export const parseRange = (value: string | null | undefined): RangeValue =>
  RANGE_OPTIONS.includes(value as RangeValue)
    ? (value as RangeValue)
    : DEFAULT_RANGE;

export const filterPointsByRange = (
  points: readonly PricePoint[],
  range: RangeValue,
  now: number,
): PricePoint[] => {
  if (range === "ALL") {
    return [...points];
  }

  const from = now - RANGE_WINDOW_MS[range];

  return points.filter(
    (point) => point.timestamp >= from && point.timestamp <= now,
  );
};

export type PriceChange = {
  absolute: number;
  percent: number;
};

export const computeChange = (
  points: readonly PricePoint[],
): PriceChange | null => {
  const values = points.map((point) => point.price).filter(isUsablePrice);

  if (values.length < 2) {
    return null;
  }

  const first = values[0];
  const last = values.at(-1) as number;
  const absolute = last - first;

  return { absolute, percent: absolute / first };
};

export type RangeView = {
  points: PricePoint[];
  change: PriceChange | null;
};

export const MAX_CHART_POINTS = 600;

export const downsamplePricePointsLttb = (
  points: readonly PricePoint[],
  maxPoints: number = MAX_CHART_POINTS,
): PricePoint[] => {
  const threshold = Math.floor(maxPoints);

  if (threshold < 3 || points.length <= threshold) {
    return [...points];
  }

  const sampled: PricePoint[] = [points[0]];
  const bucketSize = (points.length - 2) / (threshold - 2);
  let anchorIndex = 0;

  for (let bucket = 0; bucket < threshold - 2; bucket += 1) {
    const averageStart = Math.floor((bucket + 1) * bucketSize) + 1;
    const averageEnd = Math.min(
      Math.floor((bucket + 2) * bucketSize) + 1,
      points.length,
    );

    let averageX = 0;
    let averageY = 0;

    for (let index = averageStart; index < averageEnd; index += 1) {
      averageX += points[index].timestamp;
      averageY += points[index].price;
    }

    const averageCount = averageEnd - averageStart;
    averageX /= averageCount;
    averageY /= averageCount;

    const rangeStart = Math.floor(bucket * bucketSize) + 1;
    const rangeEnd = Math.floor((bucket + 1) * bucketSize) + 1;
    const anchorX = points[anchorIndex].timestamp;
    const anchorY = points[anchorIndex].price;

    let maxArea = -1;
    let selectedIndex = rangeStart;

    for (let index = rangeStart; index < rangeEnd; index += 1) {
      const pointX = points[index].timestamp;
      const pointY = points[index].price;
      const area = Math.abs(
        (anchorX - averageX) * (pointY - anchorY) -
          (anchorX - pointX) * (averageY - anchorY),
      );

      if (area > maxArea) {
        maxArea = area;
        selectedIndex = index;
      }
    }

    sampled.push(points[selectedIndex]);
    anchorIndex = selectedIndex;
  }

  sampled.push(points.at(-1) as PricePoint);

  return sampled;
};

export const buildRangeView = (
  series: PriceSeries,
  range: RangeValue,
  now: number,
): RangeView => {
  const points = filterPointsByRange(series.points, range, now);

  return { points, change: computeChange(points) };
};
