import { describe, expect, it } from "vitest";
import type { Currency, PricePoint, PriceSeries } from "../contract";
import {
  DEFAULT_RANGE,
  parseRange,
  RANGE_OPTIONS,
  type RangeValue,
} from "../range";
import {
  buildRangeView,
  computeChange,
  downsamplePricePointsLttb,
  filterPointsByRange,
} from "./range";

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2024, 5, 1);

const makePoint = (timestamp: number, price: number): PricePoint => ({
  timestamp,
  price,
});

const makeSeries = (
  points: PricePoint[],
  currency: Currency = "USD",
): PriceSeries => ({
  currency,
  points,
});

describe("parseRange", () => {
  it.each(RANGE_OPTIONS)("accepts %s", (option) => {
    expect(parseRange(option)).toBe(option);
  });

  it.each([null, undefined, "", "2D", "1d"])(
    "falls back to the default for %s",
    (value) => {
      expect(parseRange(value)).toBe(DEFAULT_RANGE);
    },
  );
});

describe("filterPointsByRange", () => {
  const points = [
    makePoint(NOW - 400 * DAY_MS, 1),
    makePoint(NOW - 200 * DAY_MS, 2),
    makePoint(NOW - 20 * DAY_MS, 3),
    makePoint(NOW - 3 * DAY_MS, 4),
    makePoint(NOW - 12 * 3_600_000, 5),
    makePoint(NOW + DAY_MS, 6),
  ];

  it("returns every point for ALL", () => {
    expect(filterPointsByRange(points, "ALL", NOW)).toEqual(points);
  });

  it("does not mutate or alias the source", () => {
    const result = filterPointsByRange(points, "ALL", NOW);

    expect(result).not.toBe(points);
  });

  it.each([
    ["1D", [4]],
    ["1W", [3, 4]],
    ["1M", [2, 3, 4]],
    ["1Y", [1, 2, 3, 4]],
  ] as const)("keeps only points inside the %s window", (range, expected) => {
    expect(filterPointsByRange(points, range, NOW)).toEqual(
      expected.map((index) => points[index]),
    );
  });

  it("includes a point exactly on the window boundary", () => {
    const boundary = [makePoint(NOW - DAY_MS, 1), makePoint(NOW, 2)];

    expect(filterPointsByRange(boundary, "1D", NOW)).toEqual(boundary);
  });

  it("excludes points after the reference time", () => {
    const result = filterPointsByRange(points, "1Y", NOW);

    expect(result).not.toContain(points[5]);
  });
});

describe("computeChange", () => {
  it("returns null with fewer than two prices", () => {
    expect(computeChange([])).toBeNull();
    expect(computeChange([makePoint(NOW, 10)])).toBeNull();
  });

  it("ignores non-positive sentinel prices", () => {
    const points = [
      makePoint(NOW, -1),
      makePoint(NOW + DAY_MS, 200),
      makePoint(NOW + 2 * DAY_MS, 300),
    ];

    expect(computeChange(points)).toEqual({
      absolute: 100,
      percent: 0.5,
    });
  });

  it("computes positive and negative changes", () => {
    expect(
      computeChange([makePoint(NOW, 200), makePoint(NOW + DAY_MS, 150)]),
    ).toEqual({ absolute: -50, percent: -0.25 });
  });
});

describe("buildRangeView", () => {
  const series = makeSeries([
    makePoint(NOW - 60 * DAY_MS, 100),
    makePoint(NOW - 30 * DAY_MS, 200),
    makePoint(NOW - 2 * DAY_MS, 300),
    makePoint(NOW, 400),
  ]);

  it("derives the change from exactly the points the chart receives", () => {
    const view = buildRangeView(series, "1M", NOW);

    expect(view.points).toEqual([
      series.points[1],
      series.points[2],
      series.points[3],
    ]);
    expect(view.change).toEqual(
      computeChange([series.points[1], series.points[2], series.points[3]]),
    );
  });

  it("narrows the window without touching the source series", () => {
    const all = buildRangeView(series, "ALL", NOW);
    const week = buildRangeView(series, "1W", NOW);

    expect(all.points).toHaveLength(4);
    expect(week.points).toHaveLength(2);
    expect(series.points).toHaveLength(4);
  });

  it("returns a null change when the window holds a single point", () => {
    const view = buildRangeView(series, "1D", NOW);

    expect(view.points).toHaveLength(1);
    expect(view.change).toBeNull();
  });

  it("supports every range option", () => {
    for (const range of RANGE_OPTIONS) {
      const view = buildRangeView(series, range as RangeValue, NOW);

      expect(Array.isArray(view.points)).toBe(true);
    }
  });
});

describe("downsamplePricePointsLttb", () => {
  const buildLong = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      makePoint(NOW + index * 3_600_000, 100 + index),
    );

  it("returns a copy when the series already fits", () => {
    const points = buildLong(10);
    const result = downsamplePricePointsLttb(points, 20);

    expect(result).toEqual(points);
    expect(result).not.toBe(points);
  });

  it("caps the chart at the requested number of points", () => {
    const result = downsamplePricePointsLttb(buildLong(5_000), 300);

    expect(result).toHaveLength(300);
  });

  it("keeps the first and last points", () => {
    const points = buildLong(5_000);
    const result = downsamplePricePointsLttb(points, 300);

    expect(result[0]).toBe(points[0]);
    expect(result[result.length - 1]).toBe(points[points.length - 1]);
  });

  it("keeps a spike that a plain stride would drop", () => {
    const points = buildLong(5_000).map((point, index) =>
      index === 2_501 ? makePoint(point.timestamp, 1_000_000) : point,
    );
    const result = downsamplePricePointsLttb(points, 300);

    expect(result).toContain(points[2_501]);
  });

  it("keeps timestamps ordered", () => {
    const result = downsamplePricePointsLttb(buildLong(5_000), 300);
    const timestamps = result.map((point) => point.timestamp);

    expect(timestamps).toEqual([...timestamps].sort((a, b) => a - b));
  });

  it("returns everything when the cap is too small to bucket", () => {
    const points = buildLong(10);

    expect(downsamplePricePointsLttb(points, 2)).toHaveLength(10);
  });
});
