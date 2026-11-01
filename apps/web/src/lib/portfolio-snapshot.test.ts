import {
  type LedgerEvent,
  type PortfolioInputs,
  type PriceSeries,
  portfolioSnapshotSchema,
  referenceTime,
  type Source,
  unrealisedGain,
  valueSeries,
} from "@zk-sats/core";
import { describe, expect, it } from "vitest";
import { makeLedgerEvent, makePricePoint, makePriceSeries } from "@/mocks";
import {
  type DerivedPortfolioSnapshot,
  derivePortfolioSnapshot,
} from "./portfolio-snapshot";

const JANUARY_10 = Date.UTC(2024, 0, 10);
const FEBRUARY_20 = Date.UTC(2024, 1, 20);
const FEBRUARY_29 = Date.UTC(2024, 1, 29);
const MARCH_5 = Date.UTC(2024, 2, 5);
const BEFORE_PRICE_START = Date.UTC(2023, 11, 31);
const HOUR_MS = 3_600_000;
const NOW = FEBRUARY_29 + HOUR_MS;

const deriveSnapshot = (
  inputs: PortfolioInputs,
  now = NOW,
): DerivedPortfolioSnapshot => derivePortfolioSnapshot(inputs, now);

const NO_SOURCES: Source[] = [];

const source = (overrides: Partial<Source> = {}): Source => ({
  id: "src_kept",
  kind: "strike",
  label: "Strike",
  status: "active",
  lastSyncedAt: null,
  lastError: null,
  createdAt: JANUARY_10,
  updatedAt: JANUARY_10,
  ...overrides,
});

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

const bucketLog = (): LedgerEvent[] => [
  makeLedgerEvent({
    id: "evt_kept",
    occurredAt: JANUARY_10,
    settlementCurrency: "USD",
    sats: 1_000_000,
    amountMinor: 20_000,
    sourceId: "src_kept",
    sourceLabel: "Strike",
  }),
  makeLedgerEvent({
    id: "evt_gone",
    occurredAt: FEBRUARY_20,
    settlementCurrency: "USD",
    sats: 400_000,
    amountMinor: 8_000,
    sourceId: "src_gone",
    sourceLabel: "Removed account",
  }),
  {
    ...makeLedgerEvent({
      id: "evt_unpriced",
      occurredAt: FEBRUARY_20,
      settlementCurrency: "USD",
      sats: 200_000,
      sourceId: "src_kept",
      sourceLabel: "Strike",
    }),
    type: "unknownBasisAcquisition" as const,
    amountMinor: null,
    basisProvenance: "unknown" as const,
  },
];

const noUsablePrices = (): PriceSeries => ({ currency: "USD", points: [] });

describe("derivePortfolioSnapshot", () => {
  it("mirrors the engine for the same log and series", () => {
    const events = inWindowLog();
    const prices = makePriceSeries();
    const snapshot = deriveSnapshot({
      events,
      prices,
      groups: [],
      sources: NO_SOURCES,
    });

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
    expect(
      deriveSnapshot({
        events,
        prices,
        groups: [],
        sources: NO_SOURCES,
      }).sats,
    ).toBe(snapshot.sats);
  });

  it("carries the ALL series from the first event to the head", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
    });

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

  it("carries the head point's timestamp and its age", () => {
    const events = inWindowLog();
    const prices = makePriceSeries();
    const snapshot = deriveSnapshot(
      { events, prices, groups: [], sources: NO_SOURCES },
      NOW,
    );

    expect(snapshot.reference).toEqual({
      timestamp: FEBRUARY_29,
      ageMs: HOUR_MS,
    });
    expect(snapshot.reference).toEqual(referenceTime(prices, NOW));
    expect(snapshot.reference?.timestamp).toBe(
      valueSeries(events, prices, "ALL", []).referenceTimestamp,
    );
  });

  it("reports a zero age for a head dated in the future", () => {
    const snapshot = deriveSnapshot(
      {
        events: inWindowLog(),
        prices: makePriceSeries(),
        groups: [],
        sources: NO_SOURCES,
      },
      FEBRUARY_29 - HOUR_MS,
    );

    expect(snapshot.reference).toEqual({ timestamp: FEBRUARY_29, ageMs: 0 });
  });

  it("carries no reference when the series has no usable price point", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: noUsablePrices(),
      groups: [],
      sources: NO_SOURCES,
    });

    expect(snapshot.reference).toBeNull();
  });

  it("skips a zero and a non-finite point when it reads the reference", () => {
    const prices = makePriceSeries({
      points: [
        makePricePoint(FEBRUARY_20, 0),
        makePricePoint(FEBRUARY_29, Number.NaN),
      ],
    });
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices,
      groups: [],
      sources: NO_SOURCES,
    });

    expect(snapshot.reference).toBeNull();
  });

  it("carries no reference for an empty log", () => {
    const snapshot = deriveSnapshot({
      events: [],
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
    });

    expect(snapshot.reference).toBeNull();
    expect(snapshot.points).toEqual([]);
  });

  it("withholds the holdings when no price point is usable", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: noUsablePrices(),
      groups: [],
      sources: NO_SOURCES,
    });

    expect(snapshot.sats).toBeNull();
    expect(snapshot.points).toEqual([]);
  });

  it("reads the cost basis from the gain figure", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
    });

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
    const snapshot = deriveSnapshot({
      events,
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
    });

    expect(snapshot.coverage.unknownSats).toBe(400_000);
    expect(snapshot.costBasisMinor).toBe(20_000);
    expect(snapshot.costBasisMinor).toBe(snapshot.gain?.costBasisMinor);
  });

  it("withholds the gain and its basis when the currencies differ", () => {
    const events = [makeLedgerEvent({ occurredAt: JANUARY_10 })];
    const snapshot = deriveSnapshot({
      events,
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
    });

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
    const snapshot = deriveSnapshot({
      events,
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
    });

    expect(snapshot.coverage).toEqual({
      knownSats: 1_000_000,
      estimatedSats: 500_000,
      unknownSats: 0,
      knownBasisMinor: 20_000,
      estimatedBasisMinor: 15_000,
    });
  });

  it("carries the comparability verdict as a discriminated result", () => {
    const comparable = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
    });
    const notComparable = deriveSnapshot({
      events: [makeLedgerEvent({ occurredAt: JANUARY_10 })],
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
    });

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
    const snapshot = deriveSnapshot({
      events,
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
    });

    expect(snapshot.points).toEqual([]);
  });

  it("names the series' currency even when an event settles elsewhere", () => {
    const snapshot = deriveSnapshot({
      events: [makeLedgerEvent({ occurredAt: JANUARY_10 })],
      prices: makePriceSeries({ currency: "EUR" }),
      groups: [],
      sources: NO_SOURCES,
    });

    expect(snapshot.currency).toBe("EUR");
  });

  it("reads a row for the source, a stale source and the unknown basis", () => {
    const snapshot = deriveSnapshot({
      events: bucketLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [source()],
    });

    expect(snapshot.breakdown).toEqual([
      {
        kind: "strike",
        sourceId: "src_kept",
        label: "Strike",
        sats: 1_000_000,
        valueMinor: 61_500,
      },
      {
        kind: "unknownSource",
        sourceId: "src_gone",
        label: "Removed account",
        sats: 400_000,
        valueMinor: 24_600,
      },
      {
        kind: "unknownBasis",
        sourceId: null,
        label: null,
        sats: 200_000,
        valueMinor: 12_300,
      },
    ]);
  });

  it("sums the breakdown to the headline sats", () => {
    const events = bucketLog();
    const prices = makePriceSeries();
    const snapshot = deriveSnapshot({
      events,
      prices,
      groups: [],
      sources: [source()],
    });

    expect(snapshot.breakdown.reduce((total, row) => total + row.sats, 0)).toBe(
      snapshot.sats,
    );
    expect(snapshot.sats).toBe(
      valueSeries(events, prices, "ALL", []).holdingsSats,
    );
  });

  it("raises the warnings the open lots and events name", () => {
    const snapshot = deriveSnapshot({
      events: bucketLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [source()],
    });

    expect(snapshot.warnings).toEqual([
      {
        id: "unknown-basis",
        kind: "unknownBasis",
        sourceId: null,
        label: null,
        count: 1,
      },
    ]);
  });

  it("emits no breakdown row without a usable price point", () => {
    const snapshot = deriveSnapshot({
      events: bucketLog(),
      prices: noUsablePrices(),
      groups: [],
      sources: [source()],
    });

    expect(snapshot.breakdown).toEqual([]);
    expect(snapshot.warnings.map((warning) => warning.kind)).toEqual([
      "unknownBasis",
    ]);
  });

  it("exposes exactly the ten fields, with four nullable", () => {
    const snapshot: DerivedPortfolioSnapshot = {
      currency: "USD",
      sats: null,
      costBasisMinor: null,
      points: [],
      reference: null,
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
      "reference",
      "sats",
      "warnings",
    ]);
    expect(
      Object.keys(
        deriveSnapshot({
          events: inWindowLog(),
          prices: makePriceSeries(),
          groups: [],
          sources: NO_SOURCES,
        }),
      ).sort(),
    ).toEqual(Object.keys(snapshot).sort());
  });

  it("keeps the snapshot schema's shape for the derived rows", () => {
    const snapshot = deriveSnapshot({
      events: bucketLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [source()],
    });

    expect(
      portfolioSnapshotSchema.parse({
        currency: snapshot.currency,
        sats: snapshot.sats,
        costBasisMinor: snapshot.costBasisMinor,
        points: snapshot.points,
        breakdown: snapshot.breakdown,
        warnings: snapshot.warnings,
      }).breakdown,
    ).toEqual(snapshot.breakdown);
  });
});
