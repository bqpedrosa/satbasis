import { describe, expect, it } from "vitest";
import type {
  PortfolioValuePoint,
  PortfolioValueSeries,
  PriceSeries,
} from "../contract";
import { buildPortfolioRangeView } from "../portfolio/range";
import { buildRangeView } from "../price";
import { RANGE_OPTIONS, type RangeValue } from "../range";
import { makeAcquisition } from "../test/ledger-events";
import type { StatementLagExclusion } from "./statement-lag";
import { rangeChange, valueSeries } from "./valuation";

const DAY_MS = 86_400_000;
const T0 = 1_700_000_000_000;

const makePoint = (
  timestamp: number,
  valueMinor: number,
): PortfolioValuePoint => ({ timestamp, valueMinor });

const makeSeries = (points: PortfolioValuePoint[]): PortfolioValueSeries => ({
  currency: "USD",
  points,
});

const priceAt = (timestamp: number): PriceSeries => ({
  currency: "USD",
  points: [{ timestamp, price: 30_000 }],
});

describe("rangeChange", () => {
  it("returns null with fewer than two points in the window", () => {
    expect(rangeChange(makeSeries([]), "ALL")).toBeNull();
    expect(rangeChange(makeSeries([makePoint(T0, 100)]), "ALL")).toBeNull();
  });

  it("returns the filtered series' absolute and percent change", () => {
    const series = makeSeries([
      makePoint(T0 - 40 * DAY_MS, 1_000),
      makePoint(T0 - 2 * DAY_MS, 1_500),
      makePoint(T0, 3_000),
    ]);

    expect(rangeChange(series, "ALL")).toEqual({
      absolute: 2_000,
      percent: 2,
    });
    expect(rangeChange(series, "1W")).toEqual({
      absolute: 1_500,
      percent: 1,
    });
  });

  it("filters on the series' own head, never on the caller's clock", () => {
    const head = T0 - 400 * DAY_MS;
    const series = makeSeries([
      makePoint(head - 2 * DAY_MS, 100),
      makePoint(head, 200),
    ]);

    expect(rangeChange(series, "1W")).toEqual({
      absolute: 100,
      percent: 1,
    });
  });

  it("reports a zero percent when the first value is zero", () => {
    const series = makeSeries([
      makePoint(T0 - DAY_MS, 0),
      makePoint(T0, 5_000),
    ]);

    expect(rangeChange(series, "1W")).toEqual({
      absolute: 5_000,
      percent: 0,
    });
  });
});

describe("a value series reproduces its own range change", () => {
  const events = [
    makeAcquisition({
      id: "evt_buy",
      occurredAt: T0,
      sats: 100_000_000,
      amountMinor: 2_000_000,
    }),
  ];
  const prices: PriceSeries = {
    currency: "USD",
    points: Array.from({ length: 400 }, (_, index) => ({
      timestamp: T0 + index * DAY_MS,
      price: 20_000 + index * 10,
    })),
  };

  for (const range of RANGE_OPTIONS) {
    it(`${range} change is the difference of its own endpoints`, () => {
      const valuation = valueSeries(events, prices, range, []);
      const points = valuation.series.points;
      const first = points[0] as PortfolioValuePoint;
      const last = points.at(-1) as PortfolioValuePoint;
      const absolute = last.valueMinor - first.valueMinor;

      expect(points.length).toBeGreaterThanOrEqual(2);
      expect(valuation.change).toEqual({
        absolute,
        percent: first.valueMinor === 0 ? 0 : absolute / first.valueMinor,
      });
      expect(valuation.change).toEqual(
        rangeChange(valuation.series, range as RangeValue),
      );
    });
  }

  it("drops every point outside the range it was built for", () => {
    const valuation = valueSeries(events, prices, "1W", []);
    const head = valuation.series.points.at(-1)?.timestamp as number;

    for (const point of valuation.series.points) {
      expect(head - point.timestamp).toBeLessThanOrEqual(7 * DAY_MS);
    }
  });

  it("keeps the range-change right edge at the head when an exclusion is checked after it", () => {
    const head = T0 + DAY_MS;
    const checkedAt = T0 + 2 * DAY_MS;
    const events = [
      makeAcquisition({
        id: "evt_head_buy",
        occurredAt: T0,
        sats: 1_000_000,
        amountMinor: 20_000,
        sourceId: "src_strike",
      }),
      makeAcquisition({
        id: "evt_after_head_buy",
        occurredAt: head + 1_000,
        sats: 200_000,
        amountMinor: 4_000,
        sourceId: "src_strike",
      }),
    ];
    const prices: PriceSeries = {
      currency: "USD",
      points: [
        { timestamp: T0, price: 60_000 },
        { timestamp: head, price: 60_000 },
      ],
    };
    const exclusion: StatementLagExclusion = {
      sourceId: "src_strike",
      sats: 700_000,
      checkedAt,
      ledgerSats: 1_200_000,
      statementLandedAt: [],
    };

    const valuation = valueSeries(events, prices, "ALL", [], undefined, [
      exclusion,
    ]);
    const view = buildPortfolioRangeView(valuation.series, "ALL", checkedAt);

    expect(valuation.holdingsSats).toBe(500_000);
    expect(valuation.series.points.at(-1)).toEqual({
      timestamp: head,
      valueMinor: 18_000,
    });
    expect(rangeChange(valuation.series, "ALL")).toEqual({
      absolute: 0,
      percent: 0,
    });
    expect(valuation.change).toEqual({ absolute: 0, percent: 0 });
    expect(view.points.map((point) => point.timestamp)).toEqual([T0, head]);
    expect(view.points.at(-1)?.timestamp).toBe(head);
    expect(view.change).toEqual({ absolute: 0, percent: 0 });
  });

  it("a constant stack with an unexplained exclusion reads the head-price change after the drawn lots are acquired", () => {
    const head = T0 + 400 * DAY_MS;
    const events = [
      makeAcquisition({
        id: "evt_stack_buy",
        occurredAt: T0,
        sats: 1_000_000,
        amountMinor: 20_000,
        sourceId: "src_strike",
      }),
    ];
    const controlEvents = [
      makeAcquisition({
        id: "evt_stack_control",
        occurredAt: T0,
        sats: 300_000,
        amountMinor: 6_000,
        sourceId: "src_strike",
      }),
    ];
    const prices: PriceSeries = {
      currency: "USD",
      points: Array.from({ length: 401 }, (_, index) => ({
        timestamp: T0 + index * DAY_MS,
        price: 20_000 + index * 10,
      })),
    };
    const exclusion: StatementLagExclusion = {
      sourceId: "src_strike",
      sats: 700_000,
      checkedAt: head - 2 * 3_600_000,
      ledgerSats: 1_000_000,
      statementLandedAt: [],
    };

    for (const range of RANGE_OPTIONS) {
      const valuation = valueSeries(events, prices, range, [], undefined, [
        exclusion,
      ]);
      const expected = valueSeries(controlEvents, prices, range, []);
      const priceChange = buildRangeView(prices, range, head).change;

      expect(valuation.change).toEqual(expected.change);
      expect(valuation.change?.percent).toBeCloseTo(
        priceChange?.percent ?? Number.NaN,
        12,
      );
    }
  });

  it("keeps the head price point as the right edge", () => {
    const valuation = valueSeries(events, prices, "1D", []);

    expect(valuation.series.points.at(-1)?.timestamp).toBe(
      prices.points.at(-1)?.timestamp,
    );
    expect(valuation.referenceTimestamp).toBe(prices.points.at(-1)?.timestamp);
  });

  it("reports no change when the log holds no event", () => {
    const valuation = valueSeries([], priceAt(T0), "ALL", []);

    expect(valuation.change).toBeNull();
  });
});
