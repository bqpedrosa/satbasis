import { describe, expect, it } from "vitest";
import type { Source } from "../contract";
import type { ReconciliationRecord } from "../reconciliation";
import {
  makeAcquisition,
  makeUnknownBasisAcquisition,
} from "../test/ledger-events";
import { makeLotFixture } from "../test/lots";
import { makePrices } from "../test/prices";
import { makeReconciliationRecord } from "../test/reconciliation";
import {
  composePortfolio,
  type Lot,
  matchStatementLag,
  realisedPnl,
  type StatementLagCorrection,
  type StatementLagExclusion,
  type StatementLagInputs,
  type StatementLagMatch,
  statementLagDormancyCause,
  unrealisedGain,
  valueSeries,
} from "./index";

const PERIOD_END = 10_000;
const CHECKED_AT = 20_000;
const ACQUIRED_AT = 15_000;

const candidate = (
  acquisitionEventId: string,
  satsRemaining: number,
  overrides: Partial<Lot> = {},
): Lot =>
  makeLotFixture({
    acquisitionEventId,
    acquiredAt: ACQUIRED_AT,
    sourceId: "wallet_src",
    sourceLabel: "Wallet",
    sats: satsRemaining,
    satsRemaining,
    basisMinor: null,
    basisProvenance: "unknown",
    ...overrides,
  });

const inputsFor = (
  lots: readonly Lot[],
  differenceSats: number,
  overrides: Partial<StatementLagInputs> = {},
): StatementLagInputs => ({
  lots,
  differenceSats,
  latestPeriodEnd: PERIOD_END,
  checkedAt: CHECKED_AT,
  walletSourceIds: ["wallet_src"],
  ...overrides,
});

describe("matchStatementLag", () => {
  it("explains the difference when one candidate subset lands within the fee allowance", () => {
    const first = candidate("evt_first", 600_000);
    const second = candidate("evt_second", 390_000);
    const decoy = candidate("evt_decoy", 100_000);

    const expected: StatementLagMatch = {
      explainedSats: 990_000,
      candidateLots: [first, second],
    };

    expect(
      matchStatementLag(inputsFor([first, second, decoy], 1_000_000)),
    ).toEqual(expected);
  });

  it("refuses when two different subsets both explain the difference", () => {
    const sameSumFirst = candidate("evt_same_first", 500_000);
    const sameSumSecond = candidate("evt_same_second", 500_000);

    expect(
      matchStatementLag(inputsFor([sameSumFirst, sameSumSecond], 500_000)),
    ).toBeNull();

    const nearLot = candidate("evt_near", 495_000);
    const exactLot = candidate("evt_exact", 500_000);

    expect(
      matchStatementLag(inputsFor([nearLot, exactLot], 500_000)),
    ).toBeNull();
  });

  it("refuses when the gap exceeds the allowance", () => {
    const largeGapLot = candidate("evt_large_gap", 99_000_000);

    expect(matchStatementLag(inputsFor([largeGapLot], 100_000_000))).toBeNull();

    const smallGapLot = candidate("evt_small_gap", 80_000);

    expect(matchStatementLag(inputsFor([smallGapLot], 100_000))).toBeNull();
  });

  it("allows the floor when the difference is small", () => {
    const lot = candidate("evt_floor", 492_000);

    expect(matchStatementLag(inputsFor([lot], 500_000))).toEqual({
      explainedSats: 492_000,
      candidateLots: [lot],
    });
  });

  it("strikes the allowance inclusively and floors one percent", () => {
    const boundaryLot = candidate("evt_boundary", 1_980_000);

    expect(matchStatementLag(inputsFor([boundaryLot], 2_000_000))).toEqual({
      explainedSats: 1_980_000,
      candidateLots: [boundaryLot],
    });

    const agreedLot = candidate("evt_agreed", 990_000);

    expect(matchStatementLag(inputsFor([agreedLot], 1_000_000))).toEqual({
      explainedSats: 990_000,
      candidateLots: [agreedLot],
    });

    const flooredLot = candidate("evt_floored", 1_222_222);

    expect(matchStatementLag(inputsFor([flooredLot], 1_234_567))).toEqual({
      explainedSats: 1_222_222,
      candidateLots: [flooredLot],
    });

    const roundedLot = candidate("evt_rounded", 1_222_221);

    expect(matchStatementLag(inputsFor([roundedLot], 1_234_567))).toBeNull();
  });

  it("excludes receipts before the statement period end, after the check, with known basis, or from a non-wallet source", () => {
    const excluded = [
      candidate("evt_before", 500_000, { acquiredAt: PERIOD_END - 1 }),
      candidate("evt_at_period_end", 500_000, { acquiredAt: PERIOD_END }),
      candidate("evt_after_check", 500_000, { acquiredAt: CHECKED_AT + 1 }),
      candidate("evt_recorded", 500_000, {
        basisMinor: 5_000,
        basisProvenance: "recorded",
      }),
      candidate("evt_user", 500_000, {
        basisMinor: 5_000,
        basisProvenance: "user",
      }),
      candidate("evt_paired", 500_000, {
        basisMinor: 5_000,
        basisProvenance: "paired",
      }),
      candidate("evt_exchange", 500_000, { sourceId: "exchange_src" }),
      candidate("evt_no_source", 500_000, { sourceId: null }),
    ];

    for (const lot of excluded) {
      expect(matchStatementLag(inputsFor([lot], 500_000))).toBeNull();
    }
  });

  it("admits a lot received exactly at the check instant", () => {
    const lot = candidate("evt_at_check", 500_000, {
      acquiredAt: CHECKED_AT,
    });

    expect(matchStatementLag(inputsFor([lot], 500_000))).toEqual({
      explainedSats: 500_000,
      candidateLots: [lot],
    });
  });

  it("contributes a partially consumed lot at its remaining sats", () => {
    const lot = candidate("evt_partial", 400_000, { sats: 1_000_000 });

    expect(matchStatementLag(inputsFor([lot], 405_000))).toEqual({
      explainedSats: 400_000,
      candidateLots: [lot],
    });
  });

  it("refuses an overshooting subset while admitting an explaining one", () => {
    const overshooting = candidate("evt_overshoot", 600_000);
    const explaining = candidate("evt_explaining", 495_000);

    expect(
      matchStatementLag(inputsFor([overshooting, explaining], 500_000)),
    ).toEqual({
      explainedSats: 495_000,
      candidateLots: [explaining],
    });

    expect(matchStatementLag(inputsFor([overshooting], 500_000))).toBeNull();
  });

  it("returns none for a non-positive difference and never for the empty subset", () => {
    const lot = candidate("evt_positive", 500_000);

    expect(matchStatementLag(inputsFor([lot], 0))).toBeNull();
    expect(matchStatementLag(inputsFor([lot], -100_000))).toBeNull();
    expect(matchStatementLag(inputsFor([], 5_000))).toBeNull();

    const smallLot = candidate("evt_small", 5_000);

    expect(matchStatementLag(inputsFor([smallLot], 5_000))).toEqual({
      explainedSats: 5_000,
      candidateLots: [smallLot],
    });
  });

  it("returns none when there is no statement period end", () => {
    const lot = candidate("evt_no_period", 500_000);

    expect(
      matchStatementLag(inputsFor([lot], 500_000, { latestPeriodEnd: null })),
    ).toBeNull();
  });
});

describe("the statement-lag correction in the portfolio readings", () => {
  const lagPrices = () =>
    makePrices([
      [1_000, 60_000],
      [10_000, 60_000],
    ]);

  const lagSources = (): Source[] => [
    {
      id: "src_strike",
      kind: "strike",
      label: "Strike",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: 1_000,
      updatedAt: 1_000,
    },
    {
      id: "src_wallet",
      kind: "wallet",
      label: "Wallet",
      status: "active",
      lastSyncedAt: null,
      lastError: null,
      createdAt: 1_000,
      updatedAt: 1_000,
    },
  ];

  const walletReceipts = () => [
    makeUnknownBasisAcquisition({
      id: "evt_receipt_one",
      occurredAt: 3_000,
      sats: 300_000,
      amountMinor: null,
      settlementCurrency: "USD",
      sourceId: "src_wallet",
      sourceLabel: "Wallet",
    }),
    makeUnknownBasisAcquisition({
      id: "evt_receipt_two",
      occurredAt: 3_500,
      sats: 400_000,
      amountMinor: null,
      settlementCurrency: "USD",
      sourceId: "src_wallet",
      sourceLabel: "Wallet",
    }),
  ];

  const lagLog = () => [
    makeAcquisition({
      id: "evt_buy_old",
      occurredAt: 1_000,
      sats: 1_000_000,
      amountMinor: 20_000,
      settlementCurrency: "USD",
      sourceId: "src_strike",
      sourceLabel: "Strike",
    }),
    makeAcquisition({
      id: "evt_buy_new",
      occurredAt: 1_500,
      sats: 500_000,
      amountMinor: 10_000,
      settlementCurrency: "USD",
      sourceId: "src_strike",
      sourceLabel: "Strike",
    }),
    ...walletReceipts(),
    makeAcquisition({
      id: "evt_buy_after",
      occurredAt: 4_500,
      sats: 400_000,
      amountMinor: 8_000,
      settlementCurrency: "USD",
      sourceId: "src_strike",
      sourceLabel: "Strike",
    }),
  ];

  const candidateLotsFor = (): Lot[] => [
    makeLotFixture({
      acquisitionEventId: "evt_receipt_one",
      acquiredAt: 3_000,
      sourceId: "src_wallet",
      sourceLabel: "Wallet",
      sats: 300_000,
      satsRemaining: 300_000,
      basisMinor: null,
      basisProvenance: "unknown",
    }),
    makeLotFixture({
      acquisitionEventId: "evt_receipt_two",
      acquiredAt: 3_500,
      sourceId: "src_wallet",
      sourceLabel: "Wallet",
      sats: 400_000,
      satsRemaining: 400_000,
      basisMinor: null,
      basisProvenance: "unknown",
    }),
  ];

  const correctionFor = (
    overrides: Partial<StatementLagCorrection> = {},
  ): StatementLagCorrection => ({
    match: { explainedSats: 700_000, candidateLots: candidateLotsFor() },
    sourceId: "src_strike",
    checkedAt: 5_000,
    ledgerSats: 1_900_000,
    statementLandedAt: [4_000],
    ...overrides,
  });

  const exclusionFor = (
    overrides: Partial<StatementLagExclusion> = {},
  ): StatementLagExclusion => ({
    sourceId: "src_strike",
    sats: 700_000,
    checkedAt: 5_000,
    ledgerSats: 1_900_000,
    statementLandedAt: [4_000],
    ...overrides,
  });

  const composeLag = (
    events: ReturnType<typeof lagLog>,
    correction?: StatementLagCorrection,
    sources: readonly Source[] = lagSources(),
    reconciliations: readonly ReconciliationRecord[] = [],
  ) =>
    composePortfolio({
      events,
      prices: lagPrices(),
      groups: [],
      sources,
      statementLag: correction === undefined ? undefined : [correction],
      reconciliations,
    });

  const rowFor = (
    breakdown: ReturnType<typeof composePortfolio>["breakdown"],
    sourceId: string,
  ) => breakdown.find((row) => row.sourceId === sourceId);

  it("consumes the oldest Strike lots first, as the stored Send will", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy_old",
        occurredAt: 1_000,
        sats: 1_000_000,
        amountMinor: 20_000,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      makeUnknownBasisAcquisition({
        id: "evt_buy_unknown_newer",
        occurredAt: 1_500,
        sats: 500_000,
        amountMinor: null,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      ...walletReceipts(),
    ];

    const { breakdown } = composeLag(
      events,
      correctionFor({ ledgerSats: 1_500_000 }),
    );

    expect(rowFor(breakdown, "src_strike")).toMatchObject({
      sats: 800_000,
      valueMinor: 48_000,
      unknownBasisSats: 500_000,
    });
    expect(rowFor(breakdown, "src_wallet")?.sats).toBe(700_000);
  });

  it("applies the virtual outflow at the latest candidate receipt time and not before", () => {
    const prices = makePrices([
      [1_000, 60_000],
      [3_000, 60_000],
      [3_499, 60_000],
      [3_500, 60_000],
      [4_500, 60_000],
      [10_000, 60_000],
    ]);

    const result = valueSeries(lagLog(), prices, "ALL", [], [correctionFor()]);

    expect(result.series.points).toEqual([
      { timestamp: 1_000, valueMinor: 60_000 },
      { timestamp: 3_000, valueMinor: 108_000 },
      { timestamp: 3_499, valueMinor: 108_000 },
      { timestamp: 3_500, valueMinor: 90_000 },
      { timestamp: 4_500, valueMinor: 114_000 },
      { timestamp: 10_000, valueMinor: 114_000 },
    ]);
  });

  it("draws a strike lot acquired exactly at the latest candidate receipt time", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy_old",
        occurredAt: 1_000,
        sats: 200_000,
        amountMinor: 4_000,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      ...walletReceipts(),
      makeAcquisition({
        id: "evt_buy_at_receipt",
        occurredAt: 3_500,
        sats: 300_000,
        amountMinor: 6_000,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      makeAcquisition({
        id: "evt_buy_after",
        occurredAt: 4_500,
        sats: 400_000,
        amountMinor: 8_000,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
    ];

    const { breakdown } = composeLag(
      events,
      correctionFor({ ledgerSats: 900_000 }),
    );

    expect(rowFor(breakdown, "src_strike")?.sats).toBe(400_000);
  });

  it("headline, gain coverage and breakdown all read the corrected Strike lots", () => {
    const events = lagLog();
    const prices = lagPrices();
    const correction = correctionFor();

    const series = valueSeries(events, prices, "ALL", [], [correction]);
    const gain = unrealisedGain(events, prices, [], undefined, [correction]);
    const { breakdown } = composeLag(events, correction);

    expect(series.holdingsSats).toBe(1_900_000);
    expect(series.referenceTimestamp).toBe(10_000);
    expect(gain.coverage).toEqual({
      knownSats: 1_200_000,
      estimatedSats: 700_000,
      unknownSats: 0,
      knownBasisMinor: 24_000,
      estimatedBasisMinor: 42_000,
    });
    expect(gain.gain).toMatchObject({
      valueMinor: 114_000,
      costBasisMinor: 66_000,
      estimatedBasisMinor: 42_000,
      gainMinor: 48_000,
      btcComponentMinor: 48_000,
      fxImpactMinor: 0,
    });
    expect(gain.gain?.percent).toBeCloseTo(0.7272727272727273, 10);
    expect(rowFor(breakdown, "src_strike")).toMatchObject({
      sats: 1_200_000,
      valueMinor: 72_000,
    });
    expect(breakdown.reduce((total, row) => total + row.sats, 0)).toBe(
      1_900_000,
    );
  });

  it("anchors an unexplained exclusion at the acquisition time of the lots it draws, not at checkedAt", () => {
    const events = [
      makeAcquisition({
        id: "evt_draw_one",
        occurredAt: 1_000,
        sats: 400_000,
        amountMinor: 8_000,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      makeAcquisition({
        id: "evt_draw_two",
        occurredAt: 2_000,
        sats: 600_000,
        amountMinor: 12_000,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      makeAcquisition({
        id: "evt_draw_after",
        occurredAt: 3_000,
        sats: 50_000,
        amountMinor: 1_500,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
    ];
    const prices = makePrices([
      [1_000, 60_000],
      [2_000, 60_000],
      [3_000, 60_000],
    ]);
    const beforeHead = exclusionFor({
      sats: 900_000,
      checkedAt: 2_500,
      ledgerSats: 1_050_000,
      statementLandedAt: [],
    });
    const afterHead = exclusionFor({
      sats: 900_000,
      checkedAt: 10_000,
      ledgerSats: 1_050_000,
      statementLandedAt: [],
    });
    const early = valueSeries(events, prices, "ALL", [], undefined, [
      beforeHead,
    ]);
    const late = valueSeries(events, prices, "ALL", [], undefined, [afterHead]);

    expect(early.series.points).toEqual([
      { timestamp: 1_000, valueMinor: 24_000 },
      { timestamp: 2_000, valueMinor: 6_000 },
      { timestamp: 3_000, valueMinor: 9_000 },
    ]);
    expect(late.series).toEqual(early.series);
    expect(late.change).toEqual(early.change);
    expect(early.holdingsSats).toBe(150_000);
    expect(late.holdingsSats).toBe(150_000);
  });

  it("draws a shortfall from the lots actually drawn and anchors at their latest acquisition", () => {
    const events = [
      makeAcquisition({
        id: "evt_short_one",
        occurredAt: 1_000,
        sats: 200_000,
        amountMinor: 4_000,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      makeAcquisition({
        id: "evt_short_two",
        occurredAt: 1_500,
        sats: 300_000,
        amountMinor: 6_000,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      makeAcquisition({
        id: "evt_short_late",
        occurredAt: 4_000,
        sats: 300_000,
        amountMinor: 6_000,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
    ];
    const prices = makePrices([
      [1_000, 60_000],
      [1_500, 60_000],
      [2_000, 60_000],
      [4_000, 60_000],
    ]);
    const exclusion = exclusionFor({
      sats: 800_000,
      checkedAt: 3_000,
      ledgerSats: 800_000,
      statementLandedAt: [],
    });
    const valuation = valueSeries(events, prices, "ALL", [], undefined, [
      exclusion,
    ]);

    expect(valuation.series.points).toEqual([
      { timestamp: 1_000, valueMinor: 12_000 },
      { timestamp: 1_500, valueMinor: 0 },
      { timestamp: 2_000, valueMinor: 0 },
      { timestamp: 4_000, valueMinor: 18_000 },
    ]);
    expect(valuation.holdingsSats).toBe(300_000);
  });

  it("applies nothing when a statement landed after the check", () => {
    const dormant = composeLag(
      lagLog(),
      correctionFor({ statementLandedAt: [4_000, 5_001] }),
    );
    const atCheck = composeLag(
      lagLog(),
      correctionFor({ statementLandedAt: [5_000] }),
    );

    expect(rowFor(dormant.breakdown, "src_strike")?.sats).toBe(1_900_000);
    expect(rowFor(atCheck.breakdown, "src_strike")?.sats).toBe(1_200_000);
  });

  it("carries the observed figure for a record made dormant by a later statement landing", () => {
    const record = makeReconciliationRecord({
      sourceId: "src_strike",
      checkedAt: 5_000,
      ledgerSats: 1_900_000,
      currentSats: 1_100_000,
      availableSats: 1_100_000,
      stacks: [{ name: "Stack A", sats: 100_000 }],
    });
    const { breakdown } = composeLag(
      lagLog(),
      correctionFor({ statementLandedAt: [4_000, 5_001] }),
      lagSources(),
      [record],
    );

    expect(rowFor(breakdown, "src_strike")).toMatchObject({
      sats: 1_900_000,
      observedSats: 1_200_000,
      checkedAt: 5_000,
    });
  });

  it("applies nothing when the stored ledger figure no longer matches the log", () => {
    for (const ledgerSats of [1_899_999, 1_900_001]) {
      const { breakdown } = composeLag(lagLog(), correctionFor({ ledgerSats }));

      expect(rowFor(breakdown, "src_strike")?.sats).toBe(1_900_000);
    }

    const { breakdown } = composeLag(lagLog(), correctionFor());

    expect(rowFor(breakdown, "src_strike")?.sats).toBe(1_200_000);
  });

  it("fires no pending-outflow warning, persists nothing and realises nothing", () => {
    const events = lagLog();
    const before = JSON.parse(JSON.stringify(events)) as unknown;

    const { breakdown, estimatedBySource, warnings, pendingOutflowEventIds } =
      composeLag(events, correctionFor());

    expect(warnings.map((warning) => warning.kind)).toEqual(["unknownBasis"]);
    expect(pendingOutflowEventIds).toEqual([]);
    expect(rowFor(breakdown, "src_wallet")).toMatchObject({
      sats: 700_000,
      unknownBasisSats: 700_000,
    });
    expect(estimatedBySource).toEqual([
      {
        sourceId: "src_wallet",
        label: "Wallet",
        sats: 700_000,
        basisMinor: 42_000,
        statementPendingSats: 700_000,
      },
    ]);
    expect(events).toEqual(before);
    expect(events).toHaveLength(5);
    expect(realisedPnl(events, lagPrices(), [])).toEqual([]);
  });

  it("draws only from the exchange source named by the correction", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy_other",
        occurredAt: 500,
        sats: 250_000,
        amountMinor: 5_000,
        settlementCurrency: "USD",
        sourceId: "src_other",
        sourceLabel: "Other",
      }),
      makeAcquisition({
        id: "evt_buy_old",
        occurredAt: 1_000,
        sats: 1_000_000,
        amountMinor: 20_000,
        settlementCurrency: "USD",
        sourceId: "src_strike",
        sourceLabel: "Strike",
      }),
      ...walletReceipts(),
    ];
    const sources = [
      ...lagSources(),
      {
        id: "src_other",
        kind: "wallet" as const,
        label: "Other",
        status: "active" as const,
        lastSyncedAt: null,
        lastError: null,
        createdAt: 500,
        updatedAt: 500,
      },
    ];

    const { breakdown } = composeLag(
      events,
      correctionFor({ ledgerSats: 1_000_000 }),
      sources,
    );

    expect(rowFor(breakdown, "src_other")?.sats).toBe(250_000);
    expect(rowFor(breakdown, "src_strike")?.sats).toBe(300_000);
    expect(rowFor(breakdown, "src_wallet")?.sats).toBe(700_000);
  });

  it("reads today's figures with no matching input", () => {
    const events = lagLog();
    const prices = lagPrices();

    expect(valueSeries(events, prices, "ALL", []).holdingsSats).toBe(2_600_000);
    expect(unrealisedGain(events, prices, []).gain).toMatchObject({
      valueMinor: 156_000,
      costBasisMinor: 80_000,
      gainMinor: 76_000,
    });
    expect(rowFor(composeLag(events).breakdown, "src_strike")?.sats).toBe(
      1_900_000,
    );
  });

  it("treats a dormant correction exactly as no correction", () => {
    const events = lagLog();
    const prices = lagPrices();
    const dormant = correctionFor({ statementLandedAt: [9_999] });

    expect(composeLag(events, dormant)).toEqual(composeLag(events));
    expect(valueSeries(events, prices, "ALL", [], [dormant])).toEqual(
      valueSeries(events, prices, "ALL", []),
    );
    expect(unrealisedGain(events, prices, [], undefined, [dormant])).toEqual(
      unrealisedGain(events, prices, []),
    );
    expect(valueSeries(events, prices, "ALL", [], [dormant]).holdingsSats).toBe(
      2_600_000,
    );
  });

  const coinbaseSource: Source = {
    id: "src_coinbase",
    kind: "coinbase",
    label: "Coinbase",
    status: "active",
    lastSyncedAt: null,
    lastError: null,
    createdAt: 1_000,
    updatedAt: 1_000,
  };

  const twoExchangeLog = () => [
    makeAcquisition({
      id: "evt_buy_old",
      occurredAt: 1_000,
      sats: 1_000_000,
      amountMinor: 20_000,
      settlementCurrency: "USD",
      sourceId: "src_strike",
      sourceLabel: "Strike",
    }),
    makeAcquisition({
      id: "evt_buy_new",
      occurredAt: 1_500,
      sats: 500_000,
      amountMinor: 10_000,
      settlementCurrency: "USD",
      sourceId: "src_strike",
      sourceLabel: "Strike",
    }),
    makeAcquisition({
      id: "evt_coin_old",
      occurredAt: 1_000,
      sats: 800_000,
      amountMinor: 16_000,
      settlementCurrency: "USD",
      sourceId: "src_coinbase",
      sourceLabel: "Coinbase",
    }),
    makeAcquisition({
      id: "evt_coin_new",
      occurredAt: 1_500,
      sats: 400_000,
      amountMinor: 8_000,
      settlementCurrency: "USD",
      sourceId: "src_coinbase",
      sourceLabel: "Coinbase",
    }),
    ...walletReceipts(),
    makeUnknownBasisAcquisition({
      id: "evt_receipt_three",
      occurredAt: 3_500,
      sats: 300_000,
      amountMinor: null,
      settlementCurrency: "USD",
      sourceId: "src_wallet",
      sourceLabel: "Wallet",
    }),
  ];

  const thirdCandidate = (): Lot => ({
    ...(candidateLotsFor()[0] as Lot),
    acquisitionEventId: "evt_receipt_three",
    acquiredAt: 3_500,
    sats: 300_000,
    satsRemaining: 300_000,
  });

  const coinbaseCorrectionFor = (
    match: StatementLagMatch,
  ): StatementLagCorrection =>
    correctionFor({
      match,
      sourceId: "src_coinbase",
      ledgerSats: 1_200_000,
    });

  it("two disjoint explained corrections both apply and overlapping corrections apply neither", () => {
    const events = twoExchangeLog();
    const sources = [...lagSources(), coinbaseSource];
    const strike = correctionFor({ ledgerSats: 1_500_000 });
    const coinbase = coinbaseCorrectionFor({
      explainedSats: 300_000,
      candidateLots: [thirdCandidate()],
    });
    const disjoint = composePortfolio({
      events,
      prices: lagPrices(),
      groups: [],
      sources,
      statementLag: [strike, coinbase],
    });

    expect(rowFor(disjoint.breakdown, "src_strike")?.sats).toBe(800_000);
    expect(rowFor(disjoint.breakdown, "src_coinbase")?.sats).toBe(900_000);
    expect(rowFor(disjoint.breakdown, "src_wallet")?.sats).toBe(1_000_000);
    expect(disjoint.estimatedBySource).toEqual([
      {
        sourceId: "src_wallet",
        label: "Wallet",
        sats: 1_000_000,
        basisMinor: 60_000,
        statementPendingSats: 1_000_000,
      },
    ]);
    expect(valueSeries(events, lagPrices(), "ALL", [], []).holdingsSats).toBe(
      valueSeries(events, lagPrices(), "ALL", []).holdingsSats,
    );

    const overlapping = composePortfolio({
      events,
      prices: lagPrices(),
      groups: [],
      sources,
      statementLag: [
        strike,
        coinbaseCorrectionFor({
          explainedSats: 300_000,
          candidateLots: [candidateLotsFor()[0] as Lot],
        }),
      ],
    });

    expect(rowFor(overlapping.breakdown, "src_strike")?.sats).toBe(1_500_000);
    expect(rowFor(overlapping.breakdown, "src_coinbase")?.sats).toBe(1_200_000);
    expect(overlapping.estimatedBySource).toEqual([
      {
        sourceId: "src_wallet",
        label: "Wallet",
        sats: 1_000_000,
        basisMinor: 60_000,
        statementPendingSats: 0,
      },
    ]);
  });

  it("applies corrections sharing the latest candidate receipt time in either input order", () => {
    const events = twoExchangeLog();
    const sources = [...lagSources(), coinbaseSource];
    const strike = correctionFor({ ledgerSats: 1_500_000 });
    const coinbase = coinbaseCorrectionFor({
      explainedSats: 300_000,
      candidateLots: [thirdCandidate()],
    });
    const read = (statementLag: StatementLagCorrection[]) =>
      composePortfolio({
        events,
        prices: lagPrices(),
        groups: [],
        sources,
        statementLag,
      }).breakdown;

    expect(read([coinbase, strike])).toEqual(read([strike, coinbase]));
    expect(rowFor(read([coinbase, strike]), "src_coinbase")?.sats).toBe(
      900_000,
    );
    expect(rowFor(read([coinbase, strike]), "src_strike")?.sats).toBe(800_000);
  });

  it("headline, gain coverage and breakdown all read the counted Strike lots when the difference is unexplained", () => {
    const events = lagLog();
    const prices = makePrices([
      [1_000, 60_000],
      [3_000, 60_000],
      [4_500, 60_000],
      [5_000, 60_000],
      [10_000, 60_000],
    ]);
    const exclusion = exclusionFor();
    const series = valueSeries(events, prices, "ALL", [], undefined, [
      exclusion,
    ]);
    const gain = unrealisedGain(events, lagPrices(), [], undefined, undefined, [
      exclusion,
    ]);
    const { breakdown, estimatedBySource } = composePortfolio({
      events,
      prices: lagPrices(),
      groups: [],
      sources: lagSources(),
      statementLagExclusions: [exclusion],
    });

    expect(series.series.points).toEqual([
      { timestamp: 1_000, valueMinor: 18_000 },
      { timestamp: 3_000, valueMinor: 66_000 },
      { timestamp: 4_500, valueMinor: 114_000 },
      { timestamp: 5_000, valueMinor: 114_000 },
      { timestamp: 10_000, valueMinor: 114_000 },
    ]);
    expect(series.holdingsSats).toBe(1_900_000);
    expect(gain.coverage).toEqual({
      knownSats: 1_200_000,
      estimatedSats: 700_000,
      unknownSats: 0,
      knownBasisMinor: 24_000,
      estimatedBasisMinor: 42_000,
    });
    expect(gain.gain).toMatchObject({
      valueMinor: 114_000,
      costBasisMinor: 66_000,
      gainMinor: 48_000,
    });
    expect(rowFor(breakdown, "src_strike")).toMatchObject({
      sats: 1_200_000,
      valueMinor: 72_000,
      uncountedSats: 700_000,
    });
    expect(rowFor(breakdown, "src_wallet")).toMatchObject({
      sats: 700_000,
      unknownBasisSats: 700_000,
      uncountedSats: 0,
    });
    expect(estimatedBySource).toEqual([
      {
        sourceId: "src_wallet",
        label: "Wallet",
        sats: 700_000,
        basisMinor: 42_000,
        statementPendingSats: 0,
      },
    ]);
    expect(breakdown.reduce((total, row) => total + row.sats, 0)).toBe(
      1_900_000,
    );
    expect(breakdown.reduce((total, row) => total + row.valueMinor, 0)).toBe(
      114_000,
    );
  });

  it("applies no exclusion on top of an applied explained correction for the same source", () => {
    const events = lagLog();
    const correction = correctionFor();
    const exclusion = exclusionFor({ sats: 200_000 });

    expect(
      valueSeries(events, lagPrices(), "ALL", [], [correction], [exclusion]),
    ).toEqual(valueSeries(events, lagPrices(), "ALL", [], [correction]));
    expect(
      unrealisedGain(
        events,
        lagPrices(),
        [],
        undefined,
        [correction],
        [exclusion],
      ),
    ).toEqual(unrealisedGain(events, lagPrices(), [], undefined, [correction]));
    expect(
      composePortfolio({
        events,
        prices: lagPrices(),
        groups: [],
        sources: lagSources(),
        statementLag: [correction],
        statementLagExclusions: [exclusion],
      }),
    ).toEqual(composeLag(events, correction));
  });

  it("the unexplained exclusion fires no pending-outflow warning, persists nothing and realises nothing", () => {
    const events = lagLog();
    const before = JSON.parse(JSON.stringify(events)) as unknown;
    const { breakdown, warnings, pendingOutflowEventIds } = composePortfolio({
      events,
      prices: lagPrices(),
      groups: [],
      sources: lagSources(),
      statementLagExclusions: [exclusionFor()],
    });

    expect(warnings.map((warning) => warning.kind)).toEqual(["unknownBasis"]);
    expect(pendingOutflowEventIds).toEqual([]);
    expect(rowFor(breakdown, "src_strike")?.sats).toBe(1_200_000);
    expect(events).toEqual(before);
    expect(realisedPnl(events, lagPrices(), [])).toEqual([]);
  });

  it("counts two unexplained sources each at their own observed figure", () => {
    const events = twoExchangeLog();
    const { breakdown } = composePortfolio({
      events,
      prices: lagPrices(),
      groups: [],
      sources: [...lagSources(), coinbaseSource],
      statementLagExclusions: [
        exclusionFor({ ledgerSats: 1_500_000 }),
        exclusionFor({
          sourceId: "src_coinbase",
          sats: 300_000,
          ledgerSats: 1_200_000,
        }),
      ],
    });

    expect(rowFor(breakdown, "src_strike")).toMatchObject({
      sats: 800_000,
      uncountedSats: 700_000,
    });
    expect(rowFor(breakdown, "src_coinbase")).toMatchObject({
      sats: 900_000,
      uncountedSats: 300_000,
    });
    expect(rowFor(breakdown, "src_wallet")?.sats).toBe(1_000_000);
  });

  it("headline lots apply an explained correction whose latest candidate receipt is after the head price timestamp", () => {
    const events = lagLog();
    const prices = makePrices([
      [1_000, 60_000],
      [3_200, 60_000],
    ]);
    const { breakdown } = composePortfolio({
      events,
      prices,
      groups: [],
      sources: lagSources(),
      statementLag: [correctionFor()],
    });

    expect(rowFor(breakdown, "src_strike")).toMatchObject({
      sats: 800_000,
      valueMinor: 48_000,
    });
    expect(rowFor(breakdown, "src_wallet")?.sats).toBe(700_000);
    expect(
      valueSeries(events, prices, "ALL", [], [correctionFor()]).holdingsSats,
    ).toBe(1_500_000);
    expect(
      unrealisedGain(events, prices, [], undefined, [correctionFor()]).gain
        ?.valueMinor,
    ).toBe(90_000);
  });

  it("names the dormancy cause without changing the guard", () => {
    const events = lagLog();

    expect(statementLagDormancyCause(events, [], correctionFor())).toBeNull();
    expect(
      statementLagDormancyCause(
        events,
        [],
        correctionFor({ statementLandedAt: [4_000, 5_001] }),
      ),
    ).toBe("statementLanded");
    expect(
      statementLagDormancyCause(
        events,
        [],
        correctionFor({ ledgerSats: 1_900_001 }),
      ),
    ).toBe("ledgerMismatch");
  });

  it("applies no unexplained exclusion when the record is dormant", () => {
    const { breakdown } = composePortfolio({
      events: lagLog(),
      prices: lagPrices(),
      groups: [],
      sources: lagSources(),
      statementLagExclusions: [
        exclusionFor({ statementLandedAt: [4_000, 5_001] }),
      ],
    });

    expect(rowFor(breakdown, "src_strike")).toMatchObject({
      sats: 1_900_000,
      uncountedSats: 0,
    });
  });
});
