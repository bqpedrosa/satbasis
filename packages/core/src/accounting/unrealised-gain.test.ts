import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../contract";
import {
  makeAcquisition,
  makeDisposal,
  makeUnknownBasisAcquisition,
} from "../test/ledger-events";
import { makePrices } from "../test/prices";
import { resolveEstimatedBasis } from "./basis";
import { computeLots } from "./compute-lots";
import { FIFO_LOT_STRATEGY } from "./strategy";
import { unrealisedGain, valueSeries } from "./valuation";

const DAY_MS = 86_400_000;
const T0 = 1_700_000_000_000;

describe("the unrealised gain", () => {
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

  it("refuses the gain and names the currencies present", () => {
    const result = unrealisedGain(mixed, prices, []);

    expect(result.gain).toBeNull();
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

  it("refuses a currency no price series can hold", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        occurredAt: T0,
        sats: 1_000_000,
        settlementCurrency: "GBP",
      }),
    ];

    expect(
      unrealisedGain(events, makePrices([[T0, 30_000]]), []).comparability,
    ).toEqual({
      kind: "notComparable",
      displayCurrency: "USD",
      currenciesPresent: ["GBP"],
    });
  });

  it("strikes the estimate in the display currency even when it refuses the gain", () => {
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
    expect(result.gain).toBeNull();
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
    });
    expect(gain?.gainMinor).not.toBe(valuation.change?.absolute);
  });
});
