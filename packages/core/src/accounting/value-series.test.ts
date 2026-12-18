import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../contract";
import { ledgerEventSchema, portfolioValueSeriesSchema } from "../contract";
import {
  makeAcquisition,
  makeInflow,
  makeOutflow,
} from "../test/ledger-events";
import { makePrices } from "../test/prices";
import { makeRandomLog } from "../test/random-log";
import { computeLots } from "./compute-lots";
import brokenPair from "./fixtures/broken-pair.json";
import multiBuySingleSell from "./fixtures/multi-buy-single-sell.json";
import openingAndOrder from "./fixtures/opening-and-order.json";
import pairedFee from "./fixtures/paired-fee.json";
import partialResidual from "./fixtures/partial-residual.json";
import twoPendingSides from "./fixtures/two-pending-sides.json";
import unbackedDisposal from "./fixtures/unbacked-disposal.json";
import type { StatementLagExclusion } from "./statement-lag";
import { FIFO_LOT_STRATEGY } from "./strategy";
import { valueSeries } from "./valuation";

const DAY_MS = 86_400_000;
const T0 = 1_700_000_000_000;

const sumOpenSats = (events: readonly LedgerEvent[]): number =>
  computeLots(events, FIFO_LOT_STRATEGY, []).lots.reduce(
    (total, lot) => total + lot.satsRemaining,
    0,
  );

describe("valueSeries holdings over time", () => {
  it("reads each prefix the way ADR-0033 reads the whole log", () => {
    const events: LedgerEvent[] = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 1_000,
        amountMinor: 5_000,
      }),
      makeOutflow({
        id: "evt_pending",
        occurredAt: T0 + DAY_MS,
        sats: 300,
        pairingStatus: "pending",
      }),
      makeInflow({
        id: "evt_unresolved",
        occurredAt: T0 + 2 * DAY_MS,
        sats: 500,
        pairingStatus: "pending",
      }),
      makeOutflow({
        id: "evt_out",
        occurredAt: T0 + 3 * DAY_MS,
        sats: 400,
        feeSats: 100,
        pairingStatus: "paired",
        pairedEventId: "evt_move_in",
      }),
      makeInflow({
        id: "evt_move_in",
        occurredAt: T0 + 3 * DAY_MS,
        sats: 300,
        pairingStatus: "paired",
        pairedEventId: "evt_out",
      }),
      makeOutflow({
        id: "evt_unpaired",
        occurredAt: T0 + 4 * DAY_MS,
        sats: 200,
        pairingStatus: "unpaired",
      }),
    ];
    const prices = makePrices([
      [T0, 1_000_000],
      [T0 + DAY_MS, 1_000_000],
      [T0 + 2 * DAY_MS, 1_000_000],
      [T0 + 3 * DAY_MS, 1_000_000],
      [T0 + 4 * DAY_MS, 1_000_000],
    ]);

    const { series } = valueSeries(events, prices, "ALL", []);

    expect(series.points.map((point) => point.valueMinor)).toEqual([
      1_000, 1_000, 1_500, 1_400, 1_200,
    ]);
  });

  it("agrees with computeLots at the head of every golden log", () => {
    const fixtures = [
      openingAndOrder,
      multiBuySingleSell,
      partialResidual,
      pairedFee,
      twoPendingSides,
      brokenPair,
      unbackedDisposal,
    ];

    for (const fixture of fixtures) {
      const events = ledgerEventSchema.array().parse(fixture.events);
      const last = Math.max(...events.map((event) => event.occurredAt));
      const prices = makePrices([
        [last - 1, 30_000],
        [last + 1, 30_000],
      ]);

      expect(valueSeries(events, prices, "ALL", []).holdingsSats).toBe(
        sumOpenSats(events),
      );
    }
  });

  it("agrees with computeLots at the head of every generated log", () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const events = makeRandomLog(seed, 30);
      const last = Math.max(...events.map((event) => event.occurredAt));
      const prices = makePrices([
        [0, 30_000],
        [last + 1, 30_000],
      ]);

      expect(valueSeries(events, prices, "ALL", []).holdingsSats).toBe(
        sumOpenSats(events),
      );
    }
  });
});

describe("valueSeries points", () => {
  const log: LedgerEvent[] = [
    makeAcquisition({
      id: "evt_buy",
      occurredAt: T0 + DAY_MS,
      sats: 100_000_000,
      amountMinor: 2_000_000,
    }),
  ];

  it("emits a point only at a usable price point", () => {
    const prices = makePrices([
      [T0, 20_000],
      [T0 + DAY_MS, 0],
      [T0 + 2 * DAY_MS, Number.NaN],
      [T0 + 3 * DAY_MS, 30_000],
    ]);
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 100_000_000,
        amountMinor: 2_000_000,
      }),
    ];

    const { series } = valueSeries(events, prices, "ALL", []);

    expect(series.points.map((point) => point.timestamp)).toEqual([
      T0,
      T0 + 3 * DAY_MS,
    ]);
    expect(series.points.map((point) => point.valueMinor)).toEqual([
      2_000_000, 3_000_000,
    ]);
  });

  it("starts at the first event, dropping an earlier price point", () => {
    const prices = makePrices([
      [T0, 20_000],
      [T0 + DAY_MS, 20_000],
      [T0 + 2 * DAY_MS, 20_000],
    ]);

    const { series } = valueSeries(log, prices, "ALL", []);

    expect(series.points.map((point) => point.timestamp)).toEqual([
      T0 + DAY_MS,
      T0 + 2 * DAY_MS,
    ]);
  });

  it("anchors the window at the head and never before the first event", () => {
    const prices = makePrices([
      [T0, 10_000],
      [T0 + DAY_MS, 20_000],
      [T0 + 2 * DAY_MS, 30_000],
      [T0 + 5 * DAY_MS, 40_000],
      [T0 + 6 * DAY_MS, 50_000],
    ]);

    expect(
      valueSeries(log, prices, "1W", []).series.points.map(
        (point) => point.timestamp,
      ),
    ).toEqual([T0 + DAY_MS, T0 + 2 * DAY_MS, T0 + 5 * DAY_MS, T0 + 6 * DAY_MS]);

    expect(
      valueSeries(log, prices, "1D", []).series.points.map(
        (point) => point.timestamp,
      ),
    ).toEqual([T0 + 5 * DAY_MS, T0 + 6 * DAY_MS]);
  });

  it("yields an empty series for an empty log", () => {
    const prices = makePrices([
      [T0, 20_000],
      [T0 + DAY_MS, 30_000],
    ]);

    expect(valueSeries([], prices, "ALL", [])).toEqual({
      series: { currency: "USD", points: [] },
      referenceTimestamp: null,
      holdingsSats: null,
      change: null,
      comparability: { kind: "comparable" },
    });
  });

  it("computes a point independently of the window that contains it", () => {
    const prices = makePrices([
      [T0, 10_000],
      [T0 + DAY_MS, 20_000],
      [T0 + 40 * DAY_MS, 30_000],
      [T0 + 400 * DAY_MS, 40_000],
    ]);
    const short = valueSeries(log, prices, "1Y", []);
    const all = valueSeries(log, prices, "ALL", []);

    for (const point of short.series.points) {
      expect(all.series.points).toContainEqual(point);
    }
  });
});

describe("valueSeries statement lag after the head", () => {
  it("points before the drawn lots' acquisition keep point-in-time holdings", () => {
    const events = [
      makeAcquisition({
        id: "evt_wallet_buy",
        occurredAt: T0,
        sats: 500_000,
        amountMinor: 10_000,
        sourceId: "src_wallet",
      }),
      makeAcquisition({
        id: "evt_strike_buy_one",
        occurredAt: T0 + DAY_MS,
        sats: 1_000_000,
        amountMinor: 20_000,
        sourceId: "src_strike",
      }),
      makeAcquisition({
        id: "evt_strike_buy_two",
        occurredAt: T0 + 2 * DAY_MS,
        sats: 200_000,
        amountMinor: 4_000,
        sourceId: "src_strike",
      }),
      makeAcquisition({
        id: "evt_strike_buy_after_head",
        occurredAt: T0 + 3 * DAY_MS,
        sats: 100_000,
        amountMinor: 2_000,
        sourceId: "src_strike",
      }),
    ];
    const prices = makePrices([
      [T0, 60_000],
      [T0 + DAY_MS, 60_000],
      [T0 + 2 * DAY_MS, 60_000],
      [T0 + 3 * DAY_MS, 60_000],
    ]);
    const exclusion: StatementLagExclusion = {
      sourceId: "src_strike",
      sats: 700_000,
      checkedAt: T0 + 4 * DAY_MS,
      ledgerSats: 1_300_000,
      statementLandedAt: [],
    };

    const valuation = valueSeries(events, prices, "ALL", [], undefined, [
      exclusion,
    ]);

    expect(valuation.series.points).toEqual([
      { timestamp: T0, valueMinor: 30_000 },
      { timestamp: T0 + DAY_MS, valueMinor: 48_000 },
      { timestamp: T0 + 2 * DAY_MS, valueMinor: 60_000 },
      { timestamp: T0 + 3 * DAY_MS, valueMinor: 66_000 },
    ]);
    expect(valuation.holdingsSats).toBe(1_100_000);
    expect(valuation.referenceTimestamp).toBe(T0 + 3 * DAY_MS);
  });
});

describe("valueSeries shape", () => {
  it("returns the contract's point and series with the price series' currency", () => {
    const prices = makePrices([[T0, 30_000]], "EUR");
    const events = [
      makeAcquisition({ id: "evt_buy", occurredAt: T0, sats: 1_000 }),
    ];

    const valuation = valueSeries(events, prices, "ALL", []);

    expect(valuation.series.currency).toBe("EUR");
    expect(portfolioValueSeriesSchema.parse(valuation.series)).toEqual(
      valuation.series,
    );
    expect(Number.isInteger(valuation.series.points[0]?.valueMinor)).toBe(true);
  });
});
