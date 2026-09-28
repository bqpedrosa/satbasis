import type { PortfolioValuePoint, PortfolioValueSeries } from "../contract";
import {
  type Change,
  computeChangeFromValues,
  downsampleLttb,
  filterByRange,
  MAX_CHART_POINTS,
  type RangeValue,
} from "../range";

const isValidValue = (value: number): boolean =>
  Number.isFinite(value) && value >= 0;

export const computeValueChange = (
  points: readonly PortfolioValuePoint[],
): Change | null =>
  computeChangeFromValues(
    points.map((point) => point.valueMinor).filter(isValidValue),
  );

export type PortfolioRangeView = {
  points: PortfolioValuePoint[];
  change: Change | null;
};

export const buildPortfolioRangeView = (
  series: PortfolioValueSeries,
  range: RangeValue,
  now: number,
): PortfolioRangeView => {
  const points = filterByRange(series.points, range, now);

  return { points, change: computeValueChange(points) };
};

export const downsampleValuePointsLttb = (
  points: readonly PortfolioValuePoint[],
  maxPoints: number = MAX_CHART_POINTS,
): PortfolioValuePoint[] =>
  downsampleLttb(
    points,
    (point) => point.timestamp,
    (point) => point.valueMinor,
    maxPoints,
  );
