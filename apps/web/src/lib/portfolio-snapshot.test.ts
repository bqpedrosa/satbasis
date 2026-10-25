import {
  type PriceSeries,
  portfolioSnapshotSchema,
  unrealisedGain,
  valueSeries,
} from "@zk-sats/core";
import { describe, expect, it } from "vitest";
import { makeLedgerEvent, makePriceSeries } from "@/mocks";
import {
  type DerivedPortfolioSnapshot,
  derivePortfolioSnapshot,
} from "./portfolio-snapshot";

const JANUARY_10 = Date.UTC(2024, 0, 10);
const FEBRUARY_20 = Date.UTC(2024, 1, 20);
const FEBRUARY_29 = Date.UTC(2024, 1, 29);
const MARCH_5 = Date.UTC(2024, 2, 5);
const BEFORE_PRICE_START = Date.UTC(2023, 11, 31);

const inWindowLog = () => [
  makeLedgerEvent({
    id: "evt_first",
    occurredAt: JANUARY_10,
    settlementCurrency: "USD",
    sats: 1_000_000,
    amountMinor: 20_000,
  }),
  makeLedgerEvent({
    id: "evt_second",
    occurredAt: FEBRUARY_20,
    settlementCurrency: "USD",
    sats: 500_000,
    amountMinor: 15_000,
  }),
];

const noUsablePrices = (): PriceSeries => ({ currency: "USD", points: [] });

describe("derivePortfolioSnapshot", () => {
  it("mirrors the engine for the same log and series", () => {
    const events = inWindowLog();
    const prices = makePriceSeries();
    const snapshot = derivePortfolioSnapshot(events, prices, []);

    expect(snapshot.sats).toBe(1_500_000);
    expect(snapshot.gain?.gainMinor).toBe(57_250);
    expect(snapshot.gain?.costBasisMinor).toBe(35_000);
    expect(snapshot.sats).toBe(
      valueSeries(events, prices, "ALL", []).holdingsSats,
    );
    expect(snapshot.gain).toEqual(unrealisedGain(events, prices, []).gain);
    expect(snapshot.coverage).toEqual(
      unrealisedGain(events, prices, []).coverage,
    );
    expect(snapshot.comparability).toEqual(
      unrealisedGain(events, prices, []).comparability,
    );
    expect(derivePortfolioSnapshot(events, prices, []).sats).toBe(
      snapshot.sats,
    );
  });

  it("carries the ALL series from the first event to the head", () => {
    const snapshot = derivePortfolioSnapshot(
      inWindowLog(),
      makePriceSeries(),
      [],
    );

    expect(snapshot.points).toHaveLength(51);
    expect(snapshot.points[0]).toEqual({
      timestamp: JANUARY_10,
      valueMinor: 60_250,
    });
    expect(snapshot.points.at(-1)).toEqual({
      timestamp: FEBRUARY_29,
      valueMinor: 92_250,
    });
  });

  it("withholds the holdings when no price point is usable", () => {
    const snapshot = derivePortfolioSnapshot(
      inWindowLog(),
      noUsablePrices(),
      [],
    );

    expect(snapshot.sats).toBeNull();
    expect(snapshot.points).toEqual([]);
  });

  it("reads the cost basis from the gain figure", () => {
    const snapshot = derivePortfolioSnapshot(
      inWindowLog(),
      makePriceSeries(),
      [],
    );

    expect(snapshot.costBasisMinor).toBe(35_000);
    expect(snapshot.costBasisMinor).toBe(snapshot.gain?.costBasisMinor);
  });

  it("reads the gain's cost basis even when a lot has no known basis", () => {
    const events = [
      makeLedgerEvent({
        id: "evt_recorded",
        occurredAt: JANUARY_10,
        settlementCurrency: "USD",
        sats: 1_000_000,
        amountMinor: 20_000,
      }),
      {
        ...makeLedgerEvent({
          id: "evt_unknown",
          occurredAt: BEFORE_PRICE_START,
        }),
        type: "unknownBasisAcquisition" as const,
        settlementCurrency: "USD",
        sats: 400_000,
        amountMinor: null,
        basisProvenance: "unknown" as const,
      },
    ];
    const snapshot = derivePortfolioSnapshot(events, makePriceSeries(), []);

    expect(snapshot.coverage.unknownSats).toBe(400_000);
    expect(snapshot.costBasisMinor).toBe(20_000);
    expect(snapshot.costBasisMinor).toBe(snapshot.gain?.costBasisMinor);
  });

  it("withholds the gain and its basis when the currencies differ", () => {
    const events = [makeLedgerEvent({ occurredAt: JANUARY_10 })];
    const snapshot = derivePortfolioSnapshot(events, makePriceSeries(), []);

    expect(events[0]?.settlementCurrency).toBe("EUR");
    expect(snapshot.gain).toBeNull();
    expect(snapshot.costBasisMinor).toBeNull();
    expect(snapshot.comparability.kind).toBe("notComparable");
  });

  it("passes the five coverage counts through unchanged", () => {
    const events = [
      makeLedgerEvent({
        id: "evt_known",
        occurredAt: JANUARY_10,
        settlementCurrency: "USD",
        sats: 1_000_000,
        amountMinor: 20_000,
      }),
      makeLedgerEvent({
        id: "evt_estimated",
        occurredAt: FEBRUARY_20,
        settlementCurrency: "USD",
        sats: 500_000,
        amountMinor: 15_000,
        basisProvenance: "estimated",
      }),
    ];
    const snapshot = derivePortfolioSnapshot(events, makePriceSeries(), []);

    expect(snapshot.coverage).toEqual({
      knownSats: 1_000_000,
      estimatedSats: 500_000,
      unknownSats: 0,
      knownBasisMinor: 20_000,
      estimatedBasisMinor: 15_000,
    });
  });

  it("carries the comparability verdict as a discriminated result", () => {
    const comparable = derivePortfolioSnapshot(
      inWindowLog(),
      makePriceSeries(),
      [],
    );
    const notComparable = derivePortfolioSnapshot(
      [makeLedgerEvent({ occurredAt: JANUARY_10 })],
      makePriceSeries(),
      [],
    );

    expect(comparable.comparability).toEqual({ kind: "comparable" });
    expect(notComparable.comparability).toEqual({
      kind: "notComparable",
      displayCurrency: "USD",
      currenciesPresent: ["EUR"],
    });
  });

  it("emits no value point when every event is after the price head", () => {
    const events = [
      makeLedgerEvent({
        occurredAt: MARCH_5,
        settlementCurrency: "USD",
        sats: 1_000_000,
        amountMinor: 20_000,
      }),
    ];
    const snapshot = derivePortfolioSnapshot(events, makePriceSeries(), []);

    expect(snapshot.points).toEqual([]);
  });

  it("names the series' currency even when an event settles elsewhere", () => {
    const snapshot = derivePortfolioSnapshot(
      [makeLedgerEvent({ occurredAt: JANUARY_10 })],
      makePriceSeries({ currency: "EUR" }),
      [],
    );

    expect(snapshot.currency).toBe("EUR");
  });

  it("exposes exactly the nine fields, with two nullable", () => {
    const snapshot: DerivedPortfolioSnapshot = {
      currency: "USD",
      sats: null,
      costBasisMinor: null,
      points: [],
      gain: null,
      coverage: {
        knownSats: 0,
        estimatedSats: 0,
        unknownSats: 0,
        knownBasisMinor: 0,
        estimatedBasisMinor: 0,
      },
      comparability: { kind: "comparable" },
      breakdown: [],
      warnings: [],
    };

    expect(Object.keys(snapshot).sort()).toEqual([
      "breakdown",
      "comparability",
      "costBasisMinor",
      "coverage",
      "currency",
      "gain",
      "points",
      "sats",
      "warnings",
    ]);
    expect(
      Object.keys(
        derivePortfolioSnapshot(inWindowLog(), makePriceSeries(), []),
      ).sort(),
    ).toEqual(Object.keys(snapshot).sort());
  });

  it("keeps the breakdown and warnings empty until #230", () => {
    const snapshot = derivePortfolioSnapshot(
      inWindowLog(),
      makePriceSeries(),
      [],
    );

    expect(snapshot.breakdown).toEqual([]);
    expect(snapshot.warnings).toEqual([]);
    expect(
      portfolioSnapshotSchema.parse({
        currency: "USD",
        sats: 1_500_000,
        costBasisMinor: 35_000,
        points: [],
        breakdown: [],
        warnings: [],
      }).sats,
    ).toBe(1_500_000);
  });
});
