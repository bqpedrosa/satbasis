import { describe, expect, expectTypeOf, it } from "vitest";
import {
  type FxSeries,
  type LedgerEvent,
  ledgerEventSchema,
  type PriceSeries,
} from "../contract";
import {
  makeAcquisition,
  makeDisposal,
  makeInflow,
  makeOutflow,
  makeUnknownBasisAcquisition,
} from "../test/ledger-events";
import { makeLotFixture } from "../test/lots";
import { type ResolvedBasis, resolveEstimatedBasis } from "./basis";
import { computeLots } from "./compute-lots";
import type { Lot, Lots } from "./lots";
import { FIFO_LOT_STRATEGY } from "./strategy";
import { valueSeries } from "./valuation";

const DAY_MS = 86_400_000;
const T0 = 1_700_000_000_000;

const makeLots = (lots: Lot[]): Lots => ({
  lots,
  totalBasisMinor: 0,
  unknownBasisSats: 0,
  pendingOutflowSats: 0,
  pendingOutflowEventIds: [],
  brokenPairEventIds: [],
  unbackedSats: 0,
  movements: [],
});

const prices: PriceSeries = {
  currency: "USD",
  points: [
    { timestamp: T0, price: 20_000 },
    { timestamp: T0 + DAY_MS, price: 40_000 },
    { timestamp: T0 + 2 * DAY_MS, price: 60_000 },
  ],
};

const unknownAt = (acquiredAt: number, satsRemaining = 2_500): Lot =>
  makeLotFixture({
    acquiredAt,
    sats: 10_000,
    satsRemaining,
    basisMinor: null,
    basisProvenance: "unknown",
  });

describe("resolveEstimatedBasis", () => {
  it("strikes an unknown lot at the nearest point at or before its receipt", () => {
    const result = resolveEstimatedBasis(
      makeLots([unknownAt(T0 + DAY_MS + 1)]),
      prices,
    );

    expect(result.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 100,
    });
  });

  it("never reaches forward to a later point", () => {
    const result = resolveEstimatedBasis(makeLots([unknownAt(T0 - 1)]), prices);

    expect(result.lots[0]?.basis).toEqual({ kind: "unknown" });
  });

  it("estimates its remaining sats, not the lot's opening quantity", () => {
    const atRemaining = resolveEstimatedBasis(
      makeLots([unknownAt(T0 + DAY_MS, 2_500)]),
      prices,
    );
    const atOpening = resolveEstimatedBasis(
      makeLots([unknownAt(T0 + DAY_MS, 10_000)]),
      prices,
    );

    expect(atRemaining.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 100,
    });
    expect(atOpening.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 400,
    });
  });

  it("takes the last point at a repeated timestamp", () => {
    const repeated: PriceSeries = {
      currency: "USD",
      points: [
        { timestamp: T0, price: 20_000 },
        { timestamp: T0, price: 40_000 },
      ],
    };

    expect(
      resolveEstimatedBasis(makeLots([unknownAt(T0)]), repeated).lots[0]?.basis,
    ).toEqual({ kind: "estimated", basisMinor: 100 });
  });

  it("keeps a known basis with its own provenance and counts a zero basis", () => {
    const result = resolveEstimatedBasis(
      makeLots([
        makeLotFixture({ basisMinor: 5_000 }),
        makeLotFixture({ basisMinor: 0, basisProvenance: "user" }),
      ]),
      prices,
    );

    expect(result.lots.map((lot) => lot.basis)).toEqual([
      { kind: "known", basisMinor: 5_000 },
      { kind: "known", basisMinor: 0 },
    ]);
    expect(result.coverage).toEqual({
      knownSats: 2_000,
      estimatedSats: 0,
      unknownSats: 0,
      knownBasisMinor: 5_000,
      estimatedBasisMinor: 0,
    });
  });

  it("keeps a persisted estimate counted as an estimate", () => {
    const result = resolveEstimatedBasis(
      makeLots([
        makeLotFixture({ basisMinor: 777, basisProvenance: "estimated" }),
      ]),
      prices,
    );

    expect(result.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 777,
    });
    expect(result.coverage.estimatedSats).toBe(1_000);
    expect(result.coverage.estimatedBasisMinor).toBe(777);
    expect(result.coverage.knownBasisMinor).toBe(0);
  });

  it("partitions the holdings into known, estimated and unknown sats", () => {
    const result = resolveEstimatedBasis(
      makeLots([
        makeLotFixture({ sats: 1_000, satsRemaining: 1_000 }),
        unknownAt(T0 + DAY_MS, 2_500),
        unknownAt(T0 - 1, 500),
      ]),
      prices,
    );

    expect(result.coverage).toEqual({
      knownSats: 1_000,
      estimatedSats: 2_500,
      unknownSats: 500,
      knownBasisMinor: 5_000,
      estimatedBasisMinor: 100,
    });
    expect(
      result.coverage.knownSats +
        result.coverage.estimatedSats +
        result.coverage.unknownSats,
    ).toBe(4_000);
  });

  it("does not mutate the lots it is given", () => {
    const lots = makeLots([
      unknownAt(T0 + DAY_MS),
      makeLotFixture({ basisMinor: 5_000 }),
    ]);
    const before = structuredClone(lots);

    resolveEstimatedBasis(lots, prices);

    expect(lots).toEqual(before);
  });

  it("returns fresh lot objects", () => {
    const lots = makeLots([makeLotFixture()]);
    const result = resolveEstimatedBasis(lots, prices);

    expect(result.lots[0]).not.toBe(lots.lots[0]);
    expect(result.lots).not.toBe(lots.lots);
  });

  it("returns a value with no event identity, so it cannot be written as one", () => {
    const events: LedgerEvent[] = [
      makeUnknownBasisAcquisition({
        id: "evt_unknown",
        occurredAt: T0 + DAY_MS,
        sats: 12_345,
        amountMinor: null,
        basisProvenance: "unknown",
      }),
    ];
    const result = resolveEstimatedBasis(
      computeLots(events, FIFO_LOT_STRATEGY, []),
      prices,
    );
    expectTypeOf<Extract<ResolvedBasis, LedgerEvent>>().toBeNever();

    expect(result.lots.map((lot) => Object.keys(lot).sort())).toEqual([
      [
        "acquiredAt",
        "acquisitionEventId",
        "basis",
        "recordedBasisMinor",
        "recordedCurrency",
        "satsRemaining",
      ],
    ]);
    expect(
      [result.lots[0], result.coverage].map(
        (member) => ledgerEventSchema.safeParse(member).success,
      ),
    ).toEqual([false, false]);
  });
});

describe("the estimate and the value share one rule", () => {
  it("cannot disagree with the value of the same lot at its receipt time", () => {
    const events: LedgerEvent[] = [
      makeUnknownBasisAcquisition({
        id: "evt_unknown",
        occurredAt: T0 + DAY_MS,
        sats: 12_345,
        amountMinor: null,
        basisProvenance: "unknown",
      }),
    ];
    const series: PriceSeries = {
      currency: "USD",
      points: [
        { timestamp: T0, price: 20_000 },
        { timestamp: T0 + DAY_MS, price: 40_000 },
      ],
    };

    const point = valueSeries(events, series, "ALL", []).series.points.at(-1);
    const lot = resolveEstimatedBasis(
      computeLots(events, FIFO_LOT_STRATEGY, []),
      series,
    ).lots[0];

    expect(point?.timestamp).toBe(T0 + DAY_MS);
    expect(lot?.basis).toEqual({
      kind: "estimated",
      basisMinor: point?.valueMinor,
    });
  });
});

describe("resolveEstimatedBasis with FX", () => {
  const eurPrices: PriceSeries = {
    currency: "EUR",
    points: [
      { timestamp: T0, price: 20_000 },
      { timestamp: T0 + 10 * DAY_MS, price: 50_000 },
    ],
  };
  const eurUsd: FxSeries = {
    baseCurrency: "EUR",
    quoteCurrency: "USD",
    points: [
      { timestamp: T0, rate: 1.1 },
      { timestamp: T0 + 10 * DAY_MS, rate: 1.2 },
    ],
  };
  const usdLookup = new Map([["evt_buy", "USD"]]);

  it("converts a recorded USD basis once at its acquisition rate", () => {
    const result = resolveEstimatedBasis(
      makeLots([
        makeLotFixture({
          acquiredAt: T0 + 2 * DAY_MS,
          basisMinor: 1_100_000,
        }),
      ]),
      eurPrices,
      { fx: eurUsd, currencyByEventId: usdLookup },
    );

    expect(result.lots[0]?.basis).toEqual({
      kind: "known",
      basisMinor: 1_000_000,
    });
    expect(result.lots[0]?.recordedBasisMinor).toBe(1_100_000);
    expect(result.lots[0]?.recordedCurrency).toBe("USD");
    expect(result.coverage.knownBasisMinor).toBe(1_000_000);
  });

  it("keeps a display-currency lot known with an empty FX series", () => {
    const result = resolveEstimatedBasis(
      makeLots([makeLotFixture({ basisMinor: 5_000 })]),
      eurPrices,
      {
        fx: { baseCurrency: "EUR", quoteCurrency: "USD", points: [] },
        currencyByEventId: new Map([["evt_buy", "EUR"]]),
      },
    );

    expect(result.lots[0]?.basis).toEqual({
      kind: "known",
      basisMinor: 5_000,
    });
  });

  it("sends a lot with no rate at or before acquisition to unknown, never zeroed", () => {
    const result = resolveEstimatedBasis(
      makeLots([makeLotFixture({ acquiredAt: T0 - 1, basisMinor: 110_000 })]),
      eurPrices,
      { fx: eurUsd, currencyByEventId: usdLookup },
    );

    expect(result.lots[0]?.basis).toEqual({ kind: "unknown" });
    expect(result.coverage).toEqual({
      knownSats: 0,
      estimatedSats: 0,
      unknownSats: 1_000,
      knownBasisMinor: 0,
      estimatedBasisMinor: 0,
    });
  });

  it("sends a lot in a currency outside SUPPORTED_CURRENCIES to unknown", () => {
    const result = resolveEstimatedBasis(
      makeLots([makeLotFixture({ basisMinor: 5_000 })]),
      eurPrices,
      {
        fx: eurUsd,
        currencyByEventId: new Map([["evt_buy", "GBP"]]),
      },
    );

    expect(result.lots[0]?.basis).toEqual({ kind: "unknown" });
    expect(result.coverage.unknownSats).toBe(1_000);
  });

  it("never FX-converts an estimated-provenance lot", () => {
    const result = resolveEstimatedBasis(
      makeLots([
        makeLotFixture({ basisMinor: 777, basisProvenance: "estimated" }),
      ]),
      eurPrices,
      { fx: eurUsd, currencyByEventId: usdLookup },
    );

    expect(result.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 777,
    });
  });

  it("keeps a recorded zero basis known at zero", () => {
    const result = resolveEstimatedBasis(
      makeLots([makeLotFixture({ basisMinor: 0 })]),
      eurPrices,
      { fx: eurUsd, currencyByEventId: usdLookup },
    );

    expect(result.lots[0]?.basis).toEqual({ kind: "known", basisMinor: 0 });
    expect(result.coverage.knownSats).toBe(1_000);
  });

  it("converts the remainder of a partially consumed lot at its origin date and currency", () => {
    const events: LedgerEvent[] = [
      makeAcquisition({
        id: "evt_buy_usd",
        occurredAt: T0 + 2 * DAY_MS,
        sats: 200_000_000,
        amountMinor: 2_200_000,
        settlementCurrency: "USD",
      }),
      makeDisposal({
        id: "evt_sell",
        occurredAt: T0 + 3 * DAY_MS,
        sats: 100_000_000,
        amountMinor: 9_999_999,
        settlementCurrency: "EUR",
      }),
    ];
    const lookup = new Map(
      events.map((event) => [event.id, event.settlementCurrency]),
    );
    const result = resolveEstimatedBasis(
      computeLots(events, FIFO_LOT_STRATEGY, []),
      eurPrices,
      { fx: eurUsd, currencyByEventId: lookup },
    );

    expect(result.lots).toHaveLength(1);
    expect(result.lots[0]?.acquisitionEventId).toBe("evt_buy_usd");
    expect(result.lots[0]?.acquiredAt).toBe(T0 + 2 * DAY_MS);
    expect(result.lots[0]?.satsRemaining).toBe(100_000_000);
    expect(result.lots[0]?.basis).toEqual({
      kind: "known",
      basisMinor: 1_000_000,
    });
    expect(result.lots[0]?.recordedCurrency).toBe("USD");
  });

  it("converts a paired lot in the currency its carried basis originated in", () => {
    const events: LedgerEvent[] = [
      makeAcquisition({
        id: "evt_buy_usd",
        occurredAt: T0 + 2 * DAY_MS,
        sats: 100_000_000,
        amountMinor: 1_100_000,
        settlementCurrency: "USD",
      }),
      makeOutflow({
        id: "evt_out",
        occurredAt: T0 + 3 * DAY_MS,
        sats: 100_000_000,
        settlementCurrency: "USD",
        pairingStatus: "paired",
        pairedEventId: "evt_in",
      }),
      makeInflow({
        id: "evt_in",
        occurredAt: T0 + 4 * DAY_MS,
        sats: 100_000_000,
        settlementCurrency: "EUR",
        pairingStatus: "paired",
        pairedEventId: "evt_out",
      }),
    ];
    const lookup = new Map(
      events.map((event) => [event.id, event.settlementCurrency]),
    );
    const fxBetweenOriginAndInflow: FxSeries = {
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      points: [
        { timestamp: T0, rate: 1.1 },
        { timestamp: T0 + 3 * DAY_MS, rate: 2.2 },
      ],
    };
    const result = resolveEstimatedBasis(
      computeLots(events, FIFO_LOT_STRATEGY, []),
      eurPrices,
      { fx: fxBetweenOriginAndInflow, currencyByEventId: lookup },
    );

    expect(result.lots).toHaveLength(1);
    expect(result.lots[0]?.acquisitionEventId).toBe("evt_buy_usd");
    expect(result.lots[0]?.acquiredAt).toBe(T0 + 2 * DAY_MS);
    expect(result.lots[0]?.basis).toEqual({
      kind: "known",
      basisMinor: 1_000_000,
    });
    expect(result.lots[0]?.recordedCurrency).toBe("USD");
  });
});

describe("resolveEstimatedBasis with carried contributions", () => {
  const usdPrices: PriceSeries = {
    currency: "USD",
    points: [
      { timestamp: T0, price: 20_000 },
      { timestamp: T0 + DAY_MS, price: 40_000 },
      { timestamp: T0 + 2 * DAY_MS, price: 60_000 },
    ],
  };
  const eurPrices: PriceSeries = {
    currency: "EUR",
    points: [
      { timestamp: T0, price: 20_000 },
      { timestamp: T0 + 10 * DAY_MS, price: 50_000 },
    ],
  };
  const eurUsd: FxSeries = {
    baseCurrency: "EUR",
    quoteCurrency: "USD",
    points: [
      { timestamp: T0, rate: 1.1 },
      { timestamp: T0 + 10 * DAY_MS, rate: 1.2 },
    ],
  };

  it("combines carried basis and receipt-date fallback as one estimated figure", () => {
    const lot = unknownAt(T0 + 2 * DAY_MS, 1_000);
    const result = resolveEstimatedBasis(makeLots([lot]), usdPrices, {
      carriedByCandidate: new Map([
        [
          lot.acquisitionEventId,
          {
            coveredSats: 1_000,
            slices: [
              {
                acquisitionEventId: "evt_origin",
                acquiredAt: T0,
                sats: 400,
                basis: 2_000,
              },
            ],
            fallbackSats: 600,
          },
        ],
      ]),
    });

    expect(result.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 2_036,
    });
    expect(result.lots[0]?.recordedBasisMinor).toBeNull();
    expect(result.lots[0]?.recordedCurrency).toBeNull();
    expect(result.coverage).toEqual({
      knownSats: 0,
      estimatedSats: 1_000,
      unknownSats: 0,
      knownBasisMinor: 0,
      estimatedBasisMinor: 2_036,
    });
  });

  it("carries a zero basis without a receipt price point when fully carried", () => {
    const lot = unknownAt(T0 + DAY_MS, 1_000);
    const result = resolveEstimatedBasis(
      makeLots([lot]),
      { currency: "USD", points: [] },
      {
        carriedByCandidate: new Map([
          [
            lot.acquisitionEventId,
            {
              coveredSats: 1_000,
              slices: [
                {
                  acquisitionEventId: "evt_origin",
                  acquiredAt: T0,
                  sats: 1_000,
                  basis: 0,
                },
              ],
              fallbackSats: 0,
            },
          ],
        ]),
      },
    );

    expect(result.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 0,
    });
    expect(result.coverage.estimatedSats).toBe(1_000);
  });

  it("scales carried and fallback portions down to the live open sats", () => {
    const lot = unknownAt(T0 + DAY_MS, 500);
    const result = resolveEstimatedBasis(makeLots([lot]), usdPrices, {
      carriedByCandidate: new Map([
        [
          lot.acquisitionEventId,
          {
            coveredSats: 1_000,
            slices: [
              {
                acquisitionEventId: "evt_origin",
                acquiredAt: T0,
                sats: 500,
                basis: 1_000,
              },
            ],
            fallbackSats: 500,
          },
        ],
      ]),
    });

    expect(result.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 510,
    });
  });

  it("scales a fully carried candidate with no fallback portion down to the live open sats", () => {
    const lot = unknownAt(T0 + DAY_MS, 500);
    const result = resolveEstimatedBasis(makeLots([lot]), usdPrices, {
      carriedByCandidate: new Map([
        [
          lot.acquisitionEventId,
          {
            coveredSats: 1_000,
            slices: [
              {
                acquisitionEventId: "evt_origin",
                acquiredAt: T0,
                sats: 1_000,
                basis: 1_000,
              },
            ],
            fallbackSats: 0,
          },
        ],
      ]),
    });

    expect(result.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 500,
    });
  });

  it("treats a carried candidate with only fallback sats as a receipt-date estimate", () => {
    const lot = unknownAt(T0 + DAY_MS, 400);
    const result = resolveEstimatedBasis(makeLots([lot]), usdPrices, {
      carriedByCandidate: new Map([
        [
          lot.acquisitionEventId,
          { coveredSats: 1_000, slices: [], fallbackSats: 1_000 },
        ],
      ]),
    });

    expect(result.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 16,
    });
  });

  it("estimates extra live sats beyond the matched capacity at the receipt date", () => {
    const lot = unknownAt(T0 + DAY_MS, 1_500);
    const result = resolveEstimatedBasis(makeLots([lot]), usdPrices, {
      carriedByCandidate: new Map([
        [
          lot.acquisitionEventId,
          {
            coveredSats: 1_000,
            slices: [
              {
                acquisitionEventId: "evt_origin",
                acquiredAt: T0,
                sats: 1_000,
                basis: 1_000,
              },
            ],
            fallbackSats: 0,
          },
        ],
      ]),
    });

    expect(result.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 1_020,
    });
  });

  it("converts a carried foreign slice once at its drawn acquisition date", () => {
    const lot = unknownAt(T0 + 10 * DAY_MS, 1_000);
    const result = resolveEstimatedBasis(makeLots([lot]), eurPrices, {
      fx: eurUsd,
      currencyByEventId: new Map([["evt_usd_origin", "USD"]]),
      carriedByCandidate: new Map([
        [
          lot.acquisitionEventId,
          {
            coveredSats: 1_000,
            slices: [
              {
                acquisitionEventId: "evt_usd_origin",
                acquiredAt: T0,
                sats: 1_000,
                basis: 11_000,
              },
            ],
            fallbackSats: 0,
          },
        ],
      ]),
    });

    expect(result.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 10_000,
    });
  });

  it("converts a carried slice in the direct supported pair", () => {
    const lot = unknownAt(T0 + DAY_MS);
    const result = resolveEstimatedBasis(
      makeLots([lot]),
      { currency: "USD", points: [{ timestamp: T0, price: 20_000 }] },
      {
        fx: eurUsd,
        currencyByEventId: new Map([["evt_eur_origin", "EUR"]]),
        carriedByCandidate: new Map([
          [
            lot.acquisitionEventId,
            {
              coveredSats: 2_500,
              slices: [
                {
                  acquisitionEventId: "evt_eur_origin",
                  acquiredAt: T0,
                  sats: 2_500,
                  basis: 10_000,
                },
              ],
              fallbackSats: 0,
            },
          ],
        ]),
      },
    );

    expect(result.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 11_000,
    });
  });

  it("carries a supported-currency foreign zero without needing an FX rate", () => {
    const lot = unknownAt(T0 + 2 * DAY_MS);
    const result = resolveEstimatedBasis(makeLots([lot]), eurPrices, {
      currencyByEventId: new Map([["evt_usd_zero", "USD"]]),
      carriedByCandidate: new Map([
        [
          lot.acquisitionEventId,
          {
            coveredSats: 2_500,
            slices: [
              {
                acquisitionEventId: "evt_usd_zero",
                acquiredAt: T0,
                sats: 2_500,
                basis: 0,
              },
            ],
            fallbackSats: 0,
          },
        ],
      ]),
    });

    expect(result.lots[0]?.basis).toEqual({
      kind: "estimated",
      basisMinor: 0,
    });
  });

  it("sends a carried slice unknown when no acquisition-date rate exists", () => {
    const lot = unknownAt(T0 + 2 * DAY_MS);
    const result = resolveEstimatedBasis(makeLots([lot]), eurPrices, {
      fx: eurUsd,
      currencyByEventId: new Map([["evt_usd_origin", "USD"]]),
      carriedByCandidate: new Map([
        [
          lot.acquisitionEventId,
          {
            coveredSats: 2_500,
            slices: [
              {
                acquisitionEventId: "evt_usd_origin",
                acquiredAt: T0 - 1,
                sats: 2_500,
                basis: 11_000,
              },
            ],
            fallbackSats: 0,
          },
        ],
      ]),
    });

    expect(result.lots[0]?.basis).toEqual({ kind: "unknown" });
    expect(result.coverage.unknownSats).toBe(2_500);
  });

  it("sends a carried slice unknown when its origin currency is unknown", () => {
    const lot = unknownAt(T0 + 2 * DAY_MS);
    const result = resolveEstimatedBasis(makeLots([lot]), eurPrices, {
      fx: eurUsd,
      currencyByEventId: new Map(),
      carriedByCandidate: new Map([
        [
          lot.acquisitionEventId,
          {
            coveredSats: 2_500,
            slices: [
              {
                acquisitionEventId: "evt_usd_origin",
                acquiredAt: T0,
                sats: 2_500,
                basis: 11_000,
              },
            ],
            fallbackSats: 0,
          },
        ],
      ]),
    });

    expect(result.lots[0]?.basis).toEqual({ kind: "unknown" });
  });

  it("sends the whole carried candidate unknown when its fallback has no receipt price", () => {
    const lot = unknownAt(T0 - 1, 2_500);
    const result = resolveEstimatedBasis(makeLots([lot]), eurPrices, {
      fx: eurUsd,
      currencyByEventId: new Map([["evt_usd_origin", "USD"]]),
      carriedByCandidate: new Map([
        [
          lot.acquisitionEventId,
          {
            coveredSats: 2_500,
            slices: [
              {
                acquisitionEventId: "evt_usd_origin",
                acquiredAt: T0,
                sats: 1_000,
                basis: 11_000,
              },
            ],
            fallbackSats: 1_500,
          },
        ],
      ]),
    });

    expect(result.lots[0]?.basis).toEqual({ kind: "unknown" });
    expect(result.coverage.unknownSats).toBe(2_500);
    expect(result.coverage.estimatedBasisMinor).toBe(0);
  });
});
