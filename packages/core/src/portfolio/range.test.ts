import { describe, expect, it } from "vitest";
import type { PortfolioValuePoint, PortfolioValueSeries } from "../contract";
import {
  buildPortfolioRangeView,
  computeValueChange,
  downsampleValuePointsLttb,
} from "./range";

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2024, 5, 1);

const makePoint = (
  timestamp: number,
  valueMinor: number,
): PortfolioValuePoint => ({
  timestamp,
  valueMinor,
});

const makeSeries = (points: PortfolioValuePoint[]): PortfolioValueSeries => ({
  currency: "USD",
  points,
});

describe("computeValueChange", () => {
  it("returns null with fewer than two points", () => {
    expect(computeValueChange([])).toBeNull();
    expect(computeValueChange([makePoint(NOW, 100)])).toBeNull();
  });

  it("computes the absolute and percent change", () => {
    expect(
      computeValueChange([
        makePoint(NOW, 1_000),
        makePoint(NOW + DAY_MS, 1_500),
      ]),
    ).toEqual({ absolute: 500, percent: 0.5 });
  });

  it("treats a zero starting value as zero percent", () => {
    expect(
      computeValueChange([makePoint(NOW, 0), makePoint(NOW + DAY_MS, 1_500)]),
    ).toEqual({ absolute: 1_500, percent: 0 });
  });

  it("ignores non-finite and negative values", () => {
    expect(
      computeValueChange([
        makePoint(NOW, -1),
        makePoint(NOW + DAY_MS, Number.NaN),
        makePoint(NOW + 2 * DAY_MS, 100),
        makePoint(NOW + 3 * DAY_MS, 200),
      ]),
    ).toEqual({ absolute: 100, percent: 1 });
  });
});

describe("buildPortfolioRangeView", () => {
  const series = makeSeries([
    makePoint(NOW - 400 * DAY_MS, 100),
    makePoint(NOW - 200 * DAY_MS, 200),
    makePoint(NOW - 20 * DAY_MS, 300),
    makePoint(NOW - 3 * DAY_MS, 400),
    makePoint(NOW - 12 * 3_600_000, 500),
    makePoint(NOW + DAY_MS, 600),
  ]);

  it("returns every point for ALL", () => {
    expect(buildPortfolioRangeView(series, "ALL", NOW).points).toEqual(
      series.points,
    );
  });

  it("keeps only points inside the window and derives the change from them", () => {
    const view = buildPortfolioRangeView(series, "1W", NOW);

    expect(view.points).toEqual([
      makePoint(NOW - 3 * DAY_MS, 400),
      makePoint(NOW - 12 * 3_600_000, 500),
    ]);
    expect(view.change).toEqual({ absolute: 100, percent: 0.25 });
  });

  it("returns a null change when the window holds too few points", () => {
    const view = buildPortfolioRangeView(
      makeSeries([makePoint(NOW, 500)]),
      "1D",
      NOW,
    );

    expect(view.change).toBeNull();
  });
});

describe("downsampleValuePointsLttb", () => {
  const buildLong = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      makePoint(NOW + index * DAY_MS, 100 + Math.sin(index) * 50),
    );

  it("returns a copy when the series already fits", () => {
    const points = buildLong(10);
    const result = downsampleValuePointsLttb(points, 20);

    expect(result).toEqual(points);
    expect(result).not.toBe(points);
  });

  it("downsamples to the threshold while keeping the endpoints", () => {
    const points = buildLong(5_000);
    const result = downsampleValuePointsLttb(points, 300);

    expect(result).toHaveLength(300);
    expect(result[0]).toEqual(points[0]);
    expect(result.at(-1)).toEqual(points.at(-1));
  });
});
