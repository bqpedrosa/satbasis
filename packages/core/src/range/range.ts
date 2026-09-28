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

export const filterByRange = <T extends { timestamp: number }>(
  points: readonly T[],
  range: RangeValue,
  now: number,
): T[] => {
  if (range === "ALL") {
    return [...points];
  }

  const from = now - RANGE_WINDOW_MS[range];

  return points.filter(
    (point) => point.timestamp >= from && point.timestamp <= now,
  );
};

export type Change = {
  absolute: number;
  percent: number;
};

export const computeChangeFromValues = (
  values: readonly number[],
): Change | null => {
  if (values.length < 2) {
    return null;
  }

  const first = values[0];
  const last = values.at(-1) as number;
  const absolute = last - first;

  return { absolute, percent: first === 0 ? 0 : absolute / first };
};

export const MAX_CHART_POINTS = 600;

export const downsampleLttb = <T>(
  points: readonly T[],
  getX: (point: T) => number,
  getY: (point: T) => number,
  maxPoints: number = MAX_CHART_POINTS,
): T[] => {
  const threshold = Math.floor(maxPoints);

  if (threshold < 3 || points.length <= threshold) {
    return [...points];
  }

  const sampled: T[] = [points[0]];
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
      averageX += getX(points[index]);
      averageY += getY(points[index]);
    }

    const averageCount = averageEnd - averageStart;
    averageX /= averageCount;
    averageY /= averageCount;

    const rangeStart = Math.floor(bucket * bucketSize) + 1;
    const rangeEnd = Math.floor((bucket + 1) * bucketSize) + 1;
    const anchorX = getX(points[anchorIndex]);
    const anchorY = getY(points[anchorIndex]);

    let maxArea = -1;
    let selectedIndex = rangeStart;

    for (let index = rangeStart; index < rangeEnd; index += 1) {
      const pointX = getX(points[index]);
      const pointY = getY(points[index]);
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

  sampled.push(points.at(-1) as T);

  return sampled;
};
