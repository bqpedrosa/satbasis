import { describe, expect, it } from "vitest";
import type { FxSeries, LedgerEvent } from "../contract";
import {
  makeAcquisition,
  makeDisposal,
  makeUnknownBasisAcquisition,
} from "../test/ledger-events";
import { makePrices } from "../test/prices";
import { resolveEstimatedBasis } from "./basis";
import { computeLots } from "./compute-lots";
import type { StatementLagExclusion } from "./statement-lag";
import { FIFO_LOT_STRATEGY } from "./strategy";
import { unrealisedGain, valueSeries } from "./valuation";

const DAY_MS = 86_400_000;
const T0 = 1_700_000_000_000;

describe("the unrealised gain", () => {
  it("reads the counted lots when an exclusion is checked after the head price timestamp", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 1_000_000,
        amountMinor: 20_000,
        settlementCurrency: "USD",
        sourceId: "src_strike",
      }),
      makeAcquisition({
        id: "evt_buy_between_head_and_check",
        occurredAt: T0 + DAY_MS + 1_000,
        sats: 200_000,
        amountMinor: 4_000,
        settlementCurrency: "USD",
        sourceId: "src_strike",
      }),
    ];
    const prices = makePrices([
      [T0, 60_000],
      [T0 + DAY_MS, 60_000],
    ]);
    const exclusion: StatementLagExclusion = {
      sourceId: "src_strike",
      sats: 700_000,
      checkedAt: T0 + 2 * DAY_MS,
      ledgerSats: 1_200_000,
      statementLandedAt: [],
    };

    const result = unrealisedGain(events, prices, [], undefined, undefined, [
      exclusion,
    ]);

    expect(result.coverage.knownSats).toBe(500_000);
    expect(result.gain).toEqual({
      valueMinor: 30_000,
      costBasisMinor: 10_000,
      estimatedBasisMinor: 0,
      gainMinor: 20_000,
      percent: 2,
      btcComponentMinor: 20_000,
      fxImpactMinor: 0,
    });
  });

  it("describes the stack at the reference time, not at the log's end", () => {
    const events = [
      makeAcquisition({
        id: "evt_early",
        settlementCurrency: "USD",
        occurredAt: T0,
        sats: 200_000_000,
        amountMinor: 4_000_000,
      }),
      makeAcquisition({
        id: "evt_late",
        settlementCurrency: "USD",
        occurredAt: T0 + 5 * DAY_MS,
        sats: 100_000_000,
        amountMinor: 3_000_000,
      }),
    ];
    const prices = makePrices([
      [T0, 20_000],
      [T0 + DAY_MS, 24_000],
    ]);

    const result = unrealisedGain(events, prices, []);

    expect(result.referenceTimestamp).toBe(T0 + DAY_MS);
    expect(result.gain).toEqual({
      valueMinor: 4_800_000,
      costBasisMinor: 4_000_000,
      estimatedBasisMinor: 0,
      gainMinor: 800_000,
      percent: 0.2,
      btcComponentMinor: 800_000,
      fxImpactMinor: 0,
    });
  });

  it("reports a zero percent when the basis is zero", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 1_000,
        amountMinor: 0,
        settlementCurrency: "USD",
      }),
    ];

    expect(unrealisedGain(events, makePrices([[T0, 30_000]]), []).gain).toEqual(
      {
        valueMinor: 30,
        costBasisMinor: 0,
        estimatedBasisMinor: 0,
        gainMinor: 30,
        percent: 0,
        btcComponentMinor: 30,
        fxImpactMinor: 0,
      },
    );
  });

  it("reports no gain at all without a usable price", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 1_000_000,
        amountMinor: 10_000,
        settlementCurrency: "USD",
      }),
    ];
    const prices = makePrices([
      [T0, 0],
      [T0 + DAY_MS, -1],
    ]);

    const result = unrealisedGain(events, prices, []);

    expect(result.referenceTimestamp).toBeNull();
    expect(result.gain).toBeNull();
    expect(result.coverage).toEqual({
      knownSats: 1_000_000,
      estimatedSats: 0,
      unknownSats: 0,
      knownBasisMinor: 10_000,
      estimatedBasisMinor: 0,
    });
  });

  it("hands out the coverage resolveEstimatedBasis reports", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 1_000_000,
        amountMinor: 10_000,
        settlementCurrency: "USD",
      }),
      makeUnknownBasisAcquisition({
        id: "evt_unknown",
        occurredAt: T0 + 2 * DAY_MS,
        sats: 10_000_000,
        amountMinor: null,
        settlementCurrency: "USD",
      }),
    ];
    const prices = makePrices([
      [T0, 20_000],
      [T0 + 3 * DAY_MS, 36_000],
    ]);

    const result = unrealisedGain(events, prices, []);
    const basis = resolveEstimatedBasis(
      computeLots(events, FIFO_LOT_STRATEGY, []),
      prices,
    );

    expect(result.coverage).toEqual(basis.coverage);
    expect(result.gain?.costBasisMinor).toBe(
      basis.coverage.knownBasisMinor + basis.coverage.estimatedBasisMinor,
    );
    expect(result.gain?.estimatedBasisMinor).toBe(
      basis.coverage.estimatedBasisMinor,
    );
  });
});

describe("the comparability verdict", () => {
  const mixed: LedgerEvent[] = [
    makeAcquisition({
      id: "evt_eur",
      occurredAt: T0,
      sats: 1_000_000,
      amountMinor: 20_000,
      settlementCurrency: "EUR",
    }),
    makeAcquisition({
      id: "evt_usd",
      occurredAt: T0 + DAY_MS,
      sats: 1_000_000,
      amountMinor: 30_000,
      settlementCurrency: "USD",
    }),
    makeDisposal({
      id: "evt_sell_eur",
      occurredAt: T0 + 2 * DAY_MS,
      sats: 1_000_000,
      settlementCurrency: "EUR",
    }),
  ];
  const prices = makePrices([
    [T0, 10_000],
    [T0 + DAY_MS, 10_000],
    [T0 + 2 * DAY_MS, 20_000],
  ]);

  it("is log-wide, not limited to the open lots' currencies", () => {
    const open = computeLots(mixed, FIFO_LOT_STRATEGY, []);

    expect(open.lots.map((lot) => lot.acquisitionEventId)).toEqual(["evt_usd"]);
    expect(unrealisedGain(mixed, prices, []).comparability).toEqual({
      kind: "notComparable",
      displayCurrency: "USD",
      currenciesPresent: ["EUR", "USD"],
    });
  });

  it("still reports a gain for the open display-currency lot and names the currencies present", () => {
    const result = unrealisedGain(mixed, prices, []);

    expect(result.gain).toEqual({
      valueMinor: 20_000,
      costBasisMinor: 30_000,
      estimatedBasisMinor: 0,
      gainMinor: -10_000,
      percent: -0.3333333333333333,
      btcComponentMinor: -10_000,
      fxImpactMinor: 0,
    });
    expect(result.coverage.knownBasisMinor).toBe(30_000);
  });

  it("keeps the series, the change, the holdings and the coverage reporting", () => {
    const valuation = valueSeries(mixed, prices, "ALL", []);
    const result = unrealisedGain(mixed, prices, []);

    expect(valuation.series.points.map((point) => point.valueMinor)).toEqual([
      10_000, 20_000, 20_000,
    ]);
    expect(valuation.holdingsSats).toBe(1_000_000);
    expect(valuation.change).toEqual({ absolute: 10_000, percent: 1 });
    expect(result.coverage).toEqual({
      knownSats: 1_000_000,
      estimatedSats: 0,
      unknownSats: 0,
      knownBasisMinor: 30_000,
      estimatedBasisMinor: 0,
    });
  });

  it("is comparable when every event names the display currency", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 1_000_000,
        settlementCurrency: "USD",
      }),
    ];

    expect(
      unrealisedGain(events, makePrices([[T0, 30_000]]), []).comparability,
    ).toEqual({ kind: "comparable" });
  });

  it("names a currency no price series can hold and keeps its lot unknown", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 1_000_000,
        settlementCurrency: "GBP",
      }),
    ];

    const result = unrealisedGain(events, makePrices([[T0, 30_000]]), []);

    expect(result.comparability).toEqual({
      kind: "notComparable",
      displayCurrency: "USD",
      currenciesPresent: ["GBP"],
    });
    expect(result.coverage.unknownSats).toBe(1_000_000);
    expect(result.gain).toEqual({
      valueMinor: 30_000,
      costBasisMinor: 0,
      estimatedBasisMinor: 0,
      gainMinor: 30_000,
      percent: 0,
      btcComponentMinor: 0,
      fxImpactMinor: 30_000,
    });
  });

  it("strikes the estimate in the display currency and reports its gain", () => {
    const events = [
      makeUnknownBasisAcquisition({
        id: "evt_unknown",
        occurredAt: T0 + DAY_MS,
        sats: 10_000_000,
        amountMinor: null,
        settlementCurrency: "EUR",
      }),
    ];
    const series = makePrices(
      [
        [T0, 30_000],
        [T0 + DAY_MS, 30_000],
      ],
      "USD",
    );

    const result = unrealisedGain(events, series, []);

    expect(result.comparability.kind).toBe("notComparable");
    expect(result.gain).toEqual({
      valueMinor: 300_000,
      costBasisMinor: 300_000,
      estimatedBasisMinor: 300_000,
      gainMinor: 0,
      percent: 0,
      btcComponentMinor: 0,
      fxImpactMinor: 0,
    });
    expect(result.coverage.estimatedBasisMinor).toBe(300_000);
  });
});

describe("the two figures stay apart", () => {
  const events = [
    makeAcquisition({
      id: "evt_first",
      occurredAt: T0,
      settlementCurrency: "USD",
      sats: 50_000_000,
      amountMinor: 1_000_000,
    }),
    makeAcquisition({
      id: "evt_second",
      occurredAt: T0 + 2 * DAY_MS,
      settlementCurrency: "USD",
      sats: 50_000_000,
      amountMinor: 1_500_000,
    }),
  ];
  const prices = makePrices([
    [T0, 20_000],
    [T0 + DAY_MS, 20_000],
    [T0 + 2 * DAY_MS, 30_000],
    [T0 + 3 * DAY_MS, 36_000],
  ]);

  it("differ when a purchase falls inside the window", () => {
    const valuation = valueSeries(events, prices, "1D", []);
    const gain = unrealisedGain(events, prices, []).gain;

    expect(valuation.change).toEqual({ absolute: 600_000, percent: 0.2 });
    expect(gain).toEqual({
      valueMinor: 3_600_000,
      costBasisMinor: 2_500_000,
      estimatedBasisMinor: 0,
      gainMinor: 1_100_000,
      percent: 0.44,
      btcComponentMinor: 1_100_000,
      fxImpactMinor: 0,
    });
    expect(gain?.gainMinor).not.toBe(valuation.change?.absolute);
  });
});

describe("the BTC/FX split", () => {
  const eurPrices = makePrices(
    [
      [T0, 20_000],
      [T0 + 10 * DAY_MS, 50_000],
    ],
    "EUR",
  );
  const eurUsd: FxSeries = {
    baseCurrency: "EUR",
    quoteCurrency: "USD",
    points: [
      { timestamp: T0, rate: 1.1 },
      { timestamp: T0 + 10 * DAY_MS, rate: 1.2 },
    ],
  };
  const usdBuy = (overrides: Parameters<typeof makeAcquisition>[0] = {}) =>
    makeAcquisition({
      id: "evt_usd",
      occurredAt: T0 + 2 * DAY_MS,
      sats: 100_000_000,
      amountMinor: 1_100_000,
      settlementCurrency: "USD",
      ...overrides,
    });

  it("splits the total gain on a mixed-currency log by construction", () => {
    const result = unrealisedGain([usdBuy()], eurPrices, [], eurUsd);

    expect(result.gain).toEqual({
      valueMinor: 5_000_000,
      costBasisMinor: 1_000_000,
      estimatedBasisMinor: 0,
      gainMinor: 4_000_000,
      percent: 4,
      btcComponentMinor: 4_083_333,
      fxImpactMinor: -83_333,
    });
    expect(
      (result.gain?.btcComponentMinor ?? 0) + (result.gain?.fxImpactMinor ?? 0),
    ).toBe(result.gain?.gainMinor);
  });

  it("floors a loss-making foreign lot's BTC component", () => {
    const result = unrealisedGain(
      [usdBuy({ amountMinor: 6_600_001 })],
      eurPrices,
      [],
      eurUsd,
    );

    expect(result.gain).toEqual({
      valueMinor: 5_000_000,
      costBasisMinor: 6_000_000,
      estimatedBasisMinor: 0,
      gainMinor: -1_000_000,
      percent: -0.16666666666666666,
      btcComponentMinor: -500_001,
      fxImpactMinor: -499_999,
    });
  });

  it("puts a lot with no acquisition rate in unknown and still reports the gain", () => {
    const result = unrealisedGain(
      [
        usdBuy({
          id: "evt_early_usd",
          occurredAt: T0 - DAY_MS,
          sats: 10_000_000,
          amountMinor: 100_000,
        }),
        usdBuy({ id: "evt_usd" }),
      ],
      eurPrices,
      [],
      eurUsd,
    );

    expect(result.coverage).toEqual({
      knownSats: 100_000_000,
      estimatedSats: 0,
      unknownSats: 10_000_000,
      knownBasisMinor: 1_000_000,
      estimatedBasisMinor: 0,
    });
    expect(result.gain).toEqual({
      valueMinor: 5_500_000,
      costBasisMinor: 1_000_000,
      estimatedBasisMinor: 0,
      gainMinor: 4_500_000,
      percent: 4.5,
      btcComponentMinor: 4_083_333,
      fxImpactMinor: 416_667,
    });
  });

  it("reports a display-currency lot with an empty FX series and zero FX impact", () => {
    const result = unrealisedGain(
      [
        makeAcquisition({
          id: "evt_eur",
          occurredAt: T0 + 2 * DAY_MS,
          sats: 100_000_000,
          amountMinor: 1_000_000,
          settlementCurrency: "EUR",
        }),
      ],
      eurPrices,
      [],
      { baseCurrency: "EUR", quoteCurrency: "USD", points: [] },
    );

    expect(result.gain).toEqual({
      valueMinor: 5_000_000,
      costBasisMinor: 1_000_000,
      estimatedBasisMinor: 0,
      gainMinor: 4_000_000,
      percent: 4,
      btcComponentMinor: 4_000_000,
      fxImpactMinor: 0,
    });
  });

  it("strikes a null-basis estimate directly in the display currency with zero FX impact", () => {
    const result = unrealisedGain(
      [
        makeUnknownBasisAcquisition({
          id: "evt_unknown",
          occurredAt: T0 + 2 * DAY_MS,
          sats: 100_000_000,
          amountMinor: null,
          settlementCurrency: "USD",
        }),
      ],
      eurPrices,
      [],
      eurUsd,
    );

    expect(result.gain).toEqual({
      valueMinor: 5_000_000,
      costBasisMinor: 2_000_000,
      estimatedBasisMinor: 2_000_000,
      gainMinor: 3_000_000,
      percent: 1.5,
      btcComponentMinor: 3_000_000,
      fxImpactMinor: 0,
    });
  });

  it("never FX-converts a stored estimated basis", () => {
    const result = unrealisedGain(
      [usdBuy({ amountMinor: 2_000_000, basisProvenance: "estimated" })],
      eurPrices,
      [],
      eurUsd,
    );

    expect(result.gain?.estimatedBasisMinor).toBe(2_000_000);
    expect(result.gain?.fxImpactMinor).toBe(0);
    expect(result.gain?.btcComponentMinor).toBe(3_000_000);
  });

  it("classifies and converts coverage with no usable BTC price, but reports no gain", () => {
    const result = unrealisedGain(
      [usdBuy()],
      makePrices(
        [
          [T0, 0],
          [T0 + 10 * DAY_MS, -1],
        ],
        "EUR",
      ),
      [],
      eurUsd,
    );

    expect(result.referenceTimestamp).toBeNull();
    expect(result.gain).toBeNull();
    expect(result.coverage.knownBasisMinor).toBe(1_000_000);
    expect(result.coverage.knownSats).toBe(100_000_000);
  });

  it("recomputes from the same stored events under another display currency and back", () => {
    const events = [usdBuy()];
    const before = structuredClone(events);
    const eurFirst = unrealisedGain(events, eurPrices, [], eurUsd).gain;
    const usdPrices = makePrices(
      [
        [T0, 22_000],
        [T0 + 10 * DAY_MS, 60_000],
      ],
      "USD",
    );
    const usd = unrealisedGain(events, usdPrices, [], eurUsd).gain;
    const eurAgain = unrealisedGain(events, eurPrices, [], eurUsd).gain;

    expect(usd).toEqual({
      valueMinor: 6_000_000,
      costBasisMinor: 1_100_000,
      estimatedBasisMinor: 0,
      gainMinor: 4_900_000,
      percent: 4.454545454545454,
      btcComponentMinor: 4_900_000,
      fxImpactMinor: 0,
    });
    expect(eurAgain).toEqual(eurFirst);
    expect(events).toEqual(before);
  });
});
