import {
  buildPortfolioRangeView,
  buildRangeView,
  type ChainStateUtxo,
  groupLedgerEvents,
  type LedgerEvent,
  type PriceSeries,
  portfolioSnapshotSchema,
  type ReconciliationRecord,
  referenceTime,
  type SelfTransferOutEvent,
  type Source,
  type StatementRecord,
  type TransferGroup,
  type UnknownBasisAcquisitionEvent,
  unrealisedGain,
  valueSeries,
} from "@satbasis/core";
import { describe, expect, it } from "vitest";
import type { WalletUnlinkedOutputs } from "@/lib";
import { makeLedgerEvent, makePricePoint, makePriceSeries } from "@/mocks";
import { makeReconciliationRecord } from "../test/reconciliation-fixtures";
import {
  type DerivedPortfolioSnapshot,
  derivePortfolioSnapshot,
  type PortfolioSnapshotInputs,
} from "./portfolio-snapshot";

const JANUARY_10 = Date.UTC(2024, 0, 10);
const FEBRUARY_20 = Date.UTC(2024, 1, 20);
const FEBRUARY_29 = Date.UTC(2024, 1, 29);
const MARCH_5 = Date.UTC(2024, 2, 5);
const BEFORE_PRICE_START = Date.UTC(2023, 11, 31);
const HOUR_MS = 3_600_000;
const NOW = FEBRUARY_29 + HOUR_MS;
const CHECKED_AT = Date.UTC(2024, 1, 21, 12);

const deriveSnapshot = (
  inputs: Omit<PortfolioSnapshotInputs, "chainState" | "unlinkedOutputs"> & {
    chainState?: readonly ChainStateUtxo[];
    unlinkedOutputs?: readonly WalletUnlinkedOutputs[];
  },
  now = NOW,
): DerivedPortfolioSnapshot =>
  derivePortfolioSnapshot(
    {
      ...inputs,
      chainState: inputs.chainState ?? [],
      unlinkedOutputs: inputs.unlinkedOutputs ?? [],
    },
    now,
  );

const NO_SOURCES: Source[] = [];

const FLOOR_TXID = "c3".repeat(32);

const chainRow = (overrides: Partial<ChainStateUtxo> = {}): ChainStateUtxo => ({
  id: `wallet_a:${FLOOR_TXID}:0`,
  walletId: "wallet_a",
  addressId: "wallet_a:0:0",
  txid: FLOOR_TXID,
  vout: 0,
  valueSats: 100_000,
  blockHeight: 800_000,
  blockTime: 1_700_000_000_000,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
  ...overrides,
});

const spentRowOf = (walletId: string): ChainStateUtxo =>
  chainRow({
    id: `${walletId}:${FLOOR_TXID}:0`,
    walletId,
    txid: "f4".repeat(32),
    valueSats: 100_000,
    spentByTxid: FLOOR_TXID,
    spentBlockHeight: 800_010,
    spentBlockTime: 1_700_000_060_000,
    spentFeeSats: 500,
  });

const changeRowOf = (walletId: string, valueSats: number): ChainStateUtxo =>
  chainRow({
    id: `${walletId}:${FLOOR_TXID}:1`,
    walletId,
    vout: 1,
    valueSats,
    blockHeight: 800_010,
    blockTime: 1_700_000_060_000,
  });

const underivedRows = (walletId = "wallet_a"): ChainStateUtxo[] => [
  spentRowOf(walletId),
  changeRowOf(walletId, 104_500),
];

const underivedWarning = (count: number) => ({
  id: "underived-spend",
  kind: "underivedSpend" as const,
  sourceId: null,
  label: null,
  count,
  sats: null,
  checkedAt: null,
});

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

const disposalLog = (): LedgerEvent[] => [
  makeLedgerEvent({
    id: "evt_buy",
    occurredAt: JANUARY_10,
    settlementCurrency: "USD",
    sats: 1_000_000,
    amountMinor: 20_000,
  }),
  {
    ...makeLedgerEvent({
      id: "evt_sale",
      occurredAt: FEBRUARY_20,
      settlementCurrency: "USD",
      sats: 400_000,
      amountMinor: 30_000,
    }),
    type: "disposal" as const,
  },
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

const coldWallet = (overrides: Partial<Source> = {}): Source =>
  source({
    id: "src_cold",
    kind: "wallet",
    label: "Cold storage",
    ...overrides,
  });

const estimatedReceipt = (
  overrides: Partial<UnknownBasisAcquisitionEvent> = {},
): UnknownBasisAcquisitionEvent => ({
  ...makeLedgerEvent({
    id: "evt_estimated_receipt",
    occurredAt: FEBRUARY_20,
    settlementCurrency: "USD",
    sats: 300_000,
    sourceId: "src_cold",
    sourceLabel: "Cold storage",
  }),
  type: "unknownBasisAcquisition",
  amountMinor: 9_000,
  basisProvenance: "estimated",
  classification: null,
  ...overrides,
});

const walletOutflow = (
  overrides: Partial<SelfTransferOutEvent> = {},
): SelfTransferOutEvent => ({
  id: "evt_wallet_out",
  type: "selfTransferOut",
  occurredAt: FEBRUARY_20,
  updatedAt: FEBRUARY_20,
  settlementCurrency: "USD",
  sats: 300_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: "src_cold",
  sourceLabel: "Cold storage",
  counterparty: null,
  externalId: null,
  txid: "a1".repeat(32),
  pairingStatus: "pending",
  pairedEventId: null,
  ...overrides,
});

const lagReceipt = (
  id: string,
  occurredAt: number,
  sats: number,
): UnknownBasisAcquisitionEvent => ({
  ...makeLedgerEvent({
    id,
    occurredAt,
    settlementCurrency: "USD",
    sats,
    sourceId: "src_cold",
    sourceLabel: "Cold storage",
  }),
  type: "unknownBasisAcquisition",
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
});

const lagEvents = (exchangeId = "src_kept") => [
  makeLedgerEvent({
    id: "evt_lag_buy_one",
    occurredAt: JANUARY_10,
    settlementCurrency: "USD",
    sats: 1_000_000,
    amountMinor: 20_000,
    sourceId: exchangeId,
    sourceLabel: "Exchange",
  }),
  makeLedgerEvent({
    id: "evt_lag_buy_two",
    occurredAt: JANUARY_10,
    settlementCurrency: "USD",
    sats: 500_000,
    amountMinor: 10_000,
    sourceId: exchangeId,
    sourceLabel: "Exchange",
  }),
  lagReceipt("evt_lag_receipt_one", FEBRUARY_20 + HOUR_MS, 300_000),
  lagReceipt("evt_lag_receipt_two", FEBRUARY_20 + 2 * HOUR_MS, 400_000),
];

const lagStatement = (
  overrides: Partial<StatementRecord> = {},
): StatementRecord => ({
  sourceId: "src_kept",
  fileName: "statement.csv",
  format: "strike",
  importedAt: FEBRUARY_20,
  period: { from: JANUARY_10, to: FEBRUARY_20 },
  unrecognisedRows: [],
  ...overrides,
});

const deriveLag = ({
  events = lagEvents(),
  sources = [source(), coldWallet()],
  reconciliations = [
    makeReconciliationRecord({
      sourceId: "src_kept",
      checkedAt: FEBRUARY_29,
      ledgerSats: 1_500_000,
      currentSats: 800_000,
      availableSats: 800_000,
    }),
  ],
  statements = [lagStatement()],
}: {
  events?: LedgerEvent[];
  sources?: Source[];
  reconciliations?: ReconciliationRecord[];
  statements?: StatementRecord[];
} = {}): DerivedPortfolioSnapshot =>
  deriveSnapshot({
    events,
    prices: makePriceSeries(),
    groups: [],
    sources,
    reconciliations,
    statements,
  });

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

  it("carries the realised rows the log derives", () => {
    const snapshot = deriveSnapshot({
      events: disposalLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
    });

    expect(snapshot.realised).toHaveLength(1);
    expect(snapshot.realised[0]?.eventId).toBe("evt_sale");
    expect(snapshot.realised[0]?.proceedsMinor).toBe(30_000);
    expect(snapshot.realised[0]?.basisMinor).toBe(8_000);
    expect(snapshot.realised[0]?.gainMinor).toBe(22_000);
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

  it("reports a gain over unknown coverage when the only lot is foreign and no FX series is supplied", () => {
    const events = [makeLedgerEvent({ occurredAt: JANUARY_10 })];
    const snapshot = deriveSnapshot({
      events,
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
    });

    expect(events[0]?.settlementCurrency).toBe("EUR");
    expect(snapshot.gain).toEqual({
      valueMinor: 153_750,
      costBasisMinor: 0,
      estimatedBasisMinor: 0,
      gainMinor: 153_750,
      percent: 0,
      btcComponentMinor: 0,
      fxImpactMinor: 153_750,
    });
    expect(snapshot.costBasisMinor).toBe(0);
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

  it("reads a row for the source and a stale source, with the source's basis-less portion", () => {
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
        sats: 1_200_000,
        valueMinor: 73_800,
        currency: "USD",
        unknownBasisSats: 200_000,
        unknownBasisValueMinor: 12_300,
        unknownBasisOriginEventIds: ["evt_unpriced"],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
      },
      {
        kind: "unknownSource",
        sourceId: "src_gone",
        label: "Removed account",
        sats: 400_000,
        valueMinor: 24_600,
        currency: "USD",
        unknownBasisSats: 0,
        unknownBasisValueMinor: 0,
        unknownBasisOriginEventIds: [],
        uncountedSats: 0,
        observedSats: null,
        checkedAt: null,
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
        sats: null,
        checkedAt: null,
      },
    ]);
  });

  it("raises one warning per undecided wallet entry, naming its source", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [
        source({ id: "src_cold", kind: "wallet", label: "Cold storage" }),
      ],
      unlinkedOutputs: [
        { sourceId: "src_cold", label: "Cold storage", count: 2, sats: 45_000 },
      ],
    });

    expect(snapshot.warnings).toEqual([
      {
        id: "wallet-unlinked-src_cold",
        kind: "walletUnlinkedOutput",
        sourceId: "src_cold",
        label: "Cold storage",
        count: 2,
        sats: 45_000,
        checkedAt: null,
      },
    ]);
  });

  it("warns for an active wallet source whose pending outflow a stored estimated receipt strands", () => {
    const snapshot = deriveSnapshot({
      events: [
        estimatedReceipt(),
        walletOutflow({ id: "evt_wallet_out_one" }),
        walletOutflow({ id: "evt_wallet_out_two" }),
        estimatedReceipt({
          id: "evt_estimated_receipt_vault",
          sourceId: "src_vault",
        }),
        walletOutflow({ id: "evt_vault_out", sourceId: "src_vault" }),
      ],
      prices: makePriceSeries(),
      groups: [],
      sources: [coldWallet(), coldWallet({ id: "src_vault", label: "Vault" })],
    });

    expect(
      snapshot.warnings.filter(
        (warning) => warning.kind === "estimatedBasisOutflow",
      ),
    ).toEqual([
      {
        id: "estimatedBasisOutflow-src_cold",
        kind: "estimatedBasisOutflow",
        sourceId: "src_cold",
        label: "Cold storage",
        count: 2,
        sats: null,
        checkedAt: null,
      },
      {
        id: "estimatedBasisOutflow-src_vault",
        kind: "estimatedBasisOutflow",
        sourceId: "src_vault",
        label: "Vault",
        count: 1,
        sats: null,
        checkedAt: null,
      },
    ]);
  });

  it("keeps the estimated-basis warning off a source that does not hold both facts", () => {
    const kindsFor = (
      events: LedgerEvent[],
      sources: Source[] = [coldWallet()],
    ) =>
      deriveSnapshot({
        events,
        prices: makePriceSeries(),
        groups: [],
        sources,
      }).warnings.map((warning) => warning.kind);

    expect(
      kindsFor([estimatedReceipt({ sourceId: "src_other" }), walletOutflow()]),
    ).not.toContain("estimatedBasisOutflow");

    expect(kindsFor([walletOutflow()])).not.toContain("estimatedBasisOutflow");

    expect(
      kindsFor([
        makeLedgerEvent({
          occurredAt: FEBRUARY_20,
          settlementCurrency: "USD",
          sourceId: "src_cold",
          basisProvenance: "estimated",
        }),
        walletOutflow(),
      ]),
    ).not.toContain("estimatedBasisOutflow");

    expect(
      kindsFor(
        [estimatedReceipt(), walletOutflow()],
        [coldWallet({ status: "syncing" })],
      ),
    ).not.toContain("estimatedBasisOutflow");

    expect(
      kindsFor(
        [estimatedReceipt(), walletOutflow()],
        [coldWallet({ kind: "strike" })],
      ),
    ).not.toContain("estimatedBasisOutflow");

    for (const status of ["dismissed", "unpaired", "disposed"] as const) {
      expect(
        kindsFor([
          estimatedReceipt(),
          walletOutflow({ pairingStatus: status }),
        ]),
      ).not.toContain("estimatedBasisOutflow");
    }
  });

  it("counts the source's whole pending-outflow slice in the estimated-basis row", () => {
    const groupOutflow = walletOutflow({
      id: "evt_group_out",
      txid: "b2".repeat(32),
    });
    const groupInflow = {
      ...walletOutflow({ id: "evt_group_in", txid: "b2".repeat(32) }),
      type: "selfTransferIn" as const,
    };
    const grouped = groupLedgerEvents({
      events: [groupOutflow, groupInflow],
      groups: [],
      outflowIds: ["evt_group_out"],
      inflowIds: ["evt_group_in"],
      now: NOW,
    });

    if (grouped.outcome !== "written") {
      throw new Error("the group fixture must be accepted");
    }

    const groups: TransferGroup[] = [grouped.group];
    const snapshot = deriveSnapshot({
      events: [
        estimatedReceipt(),
        walletOutflow({ id: "evt_out_pending" }),
        walletOutflow({ id: "evt_out_dismissed", pairingStatus: "dismissed" }),
        walletOutflow({ id: "evt_out_unpaired", pairingStatus: "unpaired" }),
        walletOutflow({ id: "evt_out_disposed", pairingStatus: "disposed" }),
        ...grouped.events,
      ],
      prices: makePriceSeries(),
      groups,
      sources: [coldWallet()],
    });

    expect(
      snapshot.warnings.filter(
        (warning) => warning.kind === "estimatedBasisOutflow",
      ),
    ).toEqual([
      {
        id: "estimatedBasisOutflow-src_cold",
        kind: "estimatedBasisOutflow",
        sourceId: "src_cold",
        label: "Cold storage",
        count: 2,
        sats: null,
        checkedAt: null,
      },
    ]);
  });

  it("warns once for a stored source whose sync failed", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [
        source({
          id: "src_broken",
          label: "Cold storage",
          status: "error",
          lastError: "CHAIN_UPSTREAM_TIMEOUT",
        }),
      ],
    });

    expect(snapshot.warnings).toEqual([
      {
        id: "sync-error-src_broken",
        kind: "syncError",
        sourceId: "src_broken",
        label: "Cold storage",
        count: null,
        sats: null,
        checkedAt: null,
      },
    ]);
  });

  it("warns once per failing source, each naming its own label", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [
        source({ id: "src_one", label: "Strike", status: "error" }),
        source({ id: "src_two", label: "Passport", status: "error" }),
      ],
    });

    expect(
      snapshot.warnings.map((warning) => [warning.sourceId, warning.label]),
    ).toEqual([
      ["src_one", "Strike"],
      ["src_two", "Passport"],
    ]);
  });

  it("keeps each failing source's warning id distinct and stable", () => {
    const inputs = {
      events: bucketLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [
        source({ id: "src_one", status: "error" }),
        source({ id: "src_two", status: "error" }),
      ],
    };
    const ids = deriveSnapshot(inputs).warnings.map((warning) => warning.id);

    expect(ids).toEqual([
      "unknown-basis",
      "sync-error-src_one",
      "sync-error-src_two",
    ]);
    expect(
      deriveSnapshot(inputs).warnings.map((warning) => warning.id),
    ).toEqual(ids);
  });

  it("reads the status, not a stale failure, when it decides to warn", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [
        source({
          id: "src_stale",
          status: "active",
          lastError: "CHAIN_UPSTREAM_TIMEOUT",
        }),
        source({ id: "src_bare", status: "error", lastError: null }),
      ],
    });

    expect(snapshot.warnings.map((warning) => warning.sourceId)).toEqual([
      "src_bare",
    ]);
  });

  it("warns nothing for a source that is not in error", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [
        source({ id: "src_active", status: "active" }),
        source({ id: "src_syncing", status: "syncing" }),
        source({ id: "src_disconnected", status: "disconnected" }),
      ],
    });

    expect(snapshot.warnings).toEqual([]);
  });

  it("warns nothing for a source the store no longer holds", () => {
    const snapshot = deriveSnapshot({
      events: bucketLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [source({ id: "src_kept", status: "active" })],
    });

    expect(snapshot.warnings.map((warning) => warning.kind)).toEqual([
      "unknownBasis",
    ]);
  });

  it("drops the warning once the source reads active again", () => {
    const prices = makePriceSeries();
    const warningsFor = (status: Source["status"]) =>
      deriveSnapshot({
        events: inWindowLog(),
        prices,
        groups: [],
        sources: [source({ id: "src_retry", status })],
      }).warnings;

    expect(warningsFor("error").map((warning) => warning.kind)).toEqual([
      "syncError",
    ]);
    expect(warningsFor("active")).toEqual([]);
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

  it("counts the transactions whose net figure could not be derived", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
      chainState: underivedRows(),
    });

    expect(snapshot.warnings).toEqual([underivedWarning(1)]);
  });

  it("counts one transaction once across two copies of its rows", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
      chainState: [
        ...underivedRows("wallet_a"),
        spentRowOf("wallet_b"),
        changeRowOf("wallet_b", 95_000),
      ],
    });

    expect(snapshot.warnings).toEqual([underivedWarning(1)]);
  });

  it("counts a floor-shaped transaction whose own output paired", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
      chainState: underivedRows(),
    });

    expect(
      snapshot.warnings.filter((warning) => warning.kind === "underivedSpend"),
    ).toEqual([underivedWarning(1)]);
  });

  it("carries no underived warning for complete rows", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
      chainState: [spentRowOf("wallet_a"), changeRowOf("wallet_a", 99_500)],
    });

    expect(
      snapshot.warnings.filter((warning) => warning.kind === "underivedSpend"),
    ).toEqual([]);
  });

  it("carries no underived warning when no chain-state row survives a restore", () => {
    const snapshot = deriveSnapshot({
      events: inWindowLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: NO_SOURCES,
      chainState: [],
    });

    expect(snapshot.warnings).toEqual([]);
  });

  it("exposes exactly the thirteen fields, with five nullable", () => {
    const snapshot: DerivedPortfolioSnapshot = {
      currency: "USD",
      sats: null,
      totalValueMinor: null,
      costBasisMinor: null,
      points: [],
      reference: null,
      gain: null,
      realised: [],
      coverage: {
        knownSats: 0,
        estimatedSats: 0,
        unknownSats: 0,
        knownBasisMinor: 0,
        estimatedBasisMinor: 0,
      },
      comparability: { kind: "comparable" },
      estimatedBySource: [],
      breakdown: [],
      warnings: [],
    };

    expect(Object.keys(snapshot).sort()).toEqual([
      "breakdown",
      "comparability",
      "costBasisMinor",
      "coverage",
      "currency",
      "estimatedBySource",
      "gain",
      "points",
      "realised",
      "reference",
      "sats",
      "totalValueMinor",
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

  it("strikes a mixed-currency log in the prices currency and converts basis with FX", () => {
    const fx = {
      baseCurrency: "EUR" as const,
      quoteCurrency: "USD" as const,
      points: [
        { timestamp: JANUARY_10, rate: 1.1 },
        { timestamp: FEBRUARY_29, rate: 1.2 },
      ],
    };
    const snapshot = deriveSnapshot({
      events: [
        makeLedgerEvent({
          id: "evt_eur_leg",
          occurredAt: JANUARY_10,
          settlementCurrency: "EUR",
          sats: 100_000,
          amountMinor: 5_000,
          sourceId: "src_eur",
          sourceLabel: "Euro account",
        }),
        makeLedgerEvent({
          id: "evt_usd_leg",
          occurredAt: JANUARY_10,
          settlementCurrency: "USD",
          sats: 100_000,
          amountMinor: 6_000,
          sourceId: "src_usd",
          sourceLabel: "Dollar account",
        }),
      ],
      prices: makePriceSeries(),
      fx,
      groups: [],
      sources: [
        source({ id: "src_eur", label: "Euro account" }),
        source({ id: "src_usd", label: "Dollar account" }),
      ],
    });

    expect(snapshot.currency).toBe("USD");
    expect(snapshot.gain?.costBasisMinor).toBe(11_500);
    expect(snapshot.gain?.gainMinor).toBe(800);
    expect(
      (snapshot.gain?.btcComponentMinor ?? 0) +
        (snapshot.gain?.fxImpactMinor ?? 0),
    ).toBe(snapshot.gain?.gainMinor);
    expect(snapshot.gain?.fxImpactMinor).toBe(500);
    expect(snapshot.breakdown.map((row) => row.currency)).toEqual([
      "USD",
      "USD",
    ]);
    expect(snapshot.breakdown.map((row) => row.valueMinor)).toEqual([
      6_150, 6_150,
    ]);
    expect(
      snapshot.breakdown.reduce((total, row) => total + row.valueMinor, 0),
    ).toBe(snapshot.gain?.valueMinor);
    expect(snapshot.realised).toEqual([]);
  });

  it("passes fx to the realised reading so a foreign basis converts at its acquisition rate", () => {
    const snapshot = deriveSnapshot({
      events: [
        makeLedgerEvent({
          id: "evt_eur_buy",
          occurredAt: JANUARY_10,
          settlementCurrency: "EUR",
          sats: 100_000,
          amountMinor: 5_500,
        }),
        {
          ...makeLedgerEvent({
            id: "evt_sale",
            occurredAt: FEBRUARY_20,
            settlementCurrency: "USD",
            sats: 50_000,
            amountMinor: 6_000,
          }),
          type: "disposal" as const,
        },
      ],
      prices: makePriceSeries(),
      fx: {
        baseCurrency: "EUR",
        quoteCurrency: "USD",
        points: [
          { timestamp: JANUARY_10, rate: 1.1 },
          { timestamp: FEBRUARY_29, rate: 1.2 },
        ],
      },
      groups: [],
      sources: NO_SOURCES,
    });

    expect(snapshot.realised).toHaveLength(1);
    expect(snapshot.realised[0]?.currency).toBe("USD");
    expect(snapshot.realised[0]?.basisMinor).toBe(3_025);
    expect(snapshot.realised[0]?.proceedsMinor).toBe(6_000);
    expect(snapshot.realised[0]?.gainMinor).toBe(2_975);
    expect(snapshot.realised[0]?.currenciesPresent).toEqual(["EUR", "USD"]);
  });

  it("sends a foreign lot with no usable FX rate to unknown coverage without withholding the gain", () => {
    const snapshot = deriveSnapshot({
      events: [
        makeLedgerEvent({
          id: "evt_early_eur",
          occurredAt: BEFORE_PRICE_START,
          settlementCurrency: "EUR",
          sats: 400_000,
          amountMinor: 9_000,
        }),
        makeLedgerEvent({
          id: "evt_usd_leg",
          occurredAt: JANUARY_10,
          settlementCurrency: "USD",
          sats: 100_000,
          amountMinor: 6_000,
        }),
      ],
      prices: makePriceSeries(),
      fx: {
        baseCurrency: "EUR",
        quoteCurrency: "USD",
        points: [{ timestamp: JANUARY_10, rate: 1.1 }],
      },
      groups: [],
      sources: NO_SOURCES,
    });

    expect(snapshot.coverage.unknownSats).toBe(400_000);
    expect(snapshot.coverage.knownBasisMinor).toBe(6_000);
    expect(snapshot.gain).not.toBeNull();
  });

  it("statementLag warning carries the source label, check date and explained sats", () => {
    const snapshot = deriveLag();

    expect(
      snapshot.warnings.filter((warning) => warning.kind === "statementLag"),
    ).toEqual([
      {
        id: "statement-lag-src_kept",
        kind: "statementLag",
        sourceId: "src_kept",
        label: "Strike",
        count: null,
        sats: 700_000,
        checkedAt: FEBRUARY_29,
      },
    ]);
    expect(snapshot.sats).toBe(1_500_000);
    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_kept")?.sats,
    ).toBe(800_000);
    expect(snapshot.estimatedBySource).toHaveLength(1);
    expect(snapshot.estimatedBySource[0]).toMatchObject({
      sourceId: "src_cold",
      label: "Cold storage",
      sats: 700_000,
      statementPendingSats: 700_000,
    });
    expect(snapshot.estimatedBySource[0]?.basisMinor).toBeGreaterThan(0);
  });

  it("reads the carried exchange-lot basis in estimated coverage and agrees with the gain reading", () => {
    const snapshot = deriveLag();

    expect(snapshot.coverage).toMatchObject({
      estimatedSats: 700_000,
      estimatedBasisMinor: 14_000,
    });
    expect(snapshot.gain?.estimatedBasisMinor).toBe(
      snapshot.coverage.estimatedBasisMinor,
    );
    expect(snapshot.costBasisMinor).toBe(
      snapshot.coverage.knownBasisMinor + snapshot.coverage.estimatedBasisMinor,
    );
    expect(snapshot.estimatedBySource).toEqual([
      {
        sourceId: "src_cold",
        label: "Cold storage",
        sats: 700_000,
        basisMinor: 14_000,
        statementPendingSats: 700_000,
      },
    ]);
  });

  it("no reconciliation input produces no statement-lag warning", () => {
    const withoutInput = deriveLag({
      reconciliations: [],
      statements: [],
    });

    expect(
      withoutInput.warnings.filter(
        (warning) => warning.kind === "statementLag",
      ),
    ).toEqual([]);
    expect(withoutInput.sats).toBe(2_200_000);
    expect(
      withoutInput.breakdown.find((row) => row.sourceId === "src_kept")?.sats,
    ).toBe(1_500_000);
    expect(
      deriveLag({
        reconciliations: [
          makeReconciliationRecord({
            sourceId: "src_kept",
            checkedAt: FEBRUARY_29,
            ledgerSats: 1_500_000,
            currentSats: 1_500_000,
            availableSats: 800_000,
          }),
        ],
      }).warnings.filter((warning) => warning.kind === "statementLag"),
    ).toEqual([]);
  });

  it("excludes the unexplained difference from every figure and carries the uncounted sats on the warning", () => {
    const events = [
      ...lagEvents().slice(0, 2),
      lagReceipt("evt_lag_receipt_one", FEBRUARY_20 + HOUR_MS, 100_000),
    ];
    const snapshot = deriveLag({ events });

    expect(
      snapshot.warnings.filter(
        (warning) => warning.kind === "statementLagUnexplained",
      ),
    ).toEqual([
      {
        id: "statement-lag-src_kept",
        kind: "statementLagUnexplained",
        sourceId: "src_kept",
        label: "Strike",
        count: null,
        sats: 700_000,
        checkedAt: FEBRUARY_29,
      },
    ]);
    expect(
      snapshot.warnings.filter((warning) => warning.kind === "statementLag"),
    ).toEqual([]);
    expect(snapshot.sats).toBe(900_000);
    expect(snapshot.coverage.knownSats).toBe(800_000);
    expect(snapshot.coverage.knownBasisMinor).toBe(16_000);
    expect(snapshot.coverage.estimatedSats).toBe(100_000);
    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_kept"),
    ).toMatchObject({
      sats: 800_000,
      uncountedSats: 700_000,
      observedSats: 800_000,
      checkedAt: FEBRUARY_29,
    });
    expect(snapshot.estimatedBySource).toEqual([
      expect.objectContaining({
        sourceId: "src_cold",
        sats: 100_000,
        statementPendingSats: 0,
      }),
    ]);
    expect(snapshot.realised).toEqual([]);
    expect(snapshot.breakdown.reduce((total, row) => total + row.sats, 0)).toBe(
      snapshot.sats,
    );
    expect(
      snapshot.breakdown.reduce((total, row) => total + row.valueMinor, 0),
    ).toBe(snapshot.gain?.valueMinor);
  });

  it("excludes the difference with no statement period end on record", () => {
    const snapshot = deriveLag({ statements: [] });

    expect(
      snapshot.warnings.filter(
        (warning) => warning.kind === "statementLagUnexplained",
      ),
    ).toEqual([
      expect.objectContaining({
        id: "statement-lag-src_kept",
        sats: 700_000,
        checkedAt: FEBRUARY_29,
      }),
    ]);
    expect(snapshot.sats).toBe(1_500_000);
    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_kept"),
    ).toMatchObject({
      sats: 800_000,
      uncountedSats: 700_000,
    });
    expect(snapshot.breakdown.reduce((total, row) => total + row.sats, 0)).toBe(
      snapshot.sats,
    );
    expect(
      snapshot.breakdown.reduce((total, row) => total + row.valueMinor, 0),
    ).toBe(snapshot.gain?.valueMinor);
  });

  it("observed above the ledger changes no figure", () => {
    const above = deriveLag({
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_500_000,
          currentSats: 1_600_000,
          availableSats: 1_600_000,
        }),
      ],
    });
    const exact = deriveLag({
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_500_000,
          currentSats: 1_500_000,
          availableSats: 1_500_000,
        }),
      ],
    });

    for (const snapshot of [above, exact]) {
      expect(
        snapshot.warnings.filter((warning) =>
          warning.kind.startsWith("statementLag"),
        ),
      ).toEqual([]);
      expect(snapshot.sats).toBe(2_200_000);
      expect(
        snapshot.breakdown.find((row) => row.sourceId === "src_kept"),
      ).toMatchObject({
        sats: 1_500_000,
        uncountedSats: 0,
      });
    }
  });

  it("applies the explained correction when a statement landed after the check and the ledger still matches", () => {
    const landedLate = deriveLag({
      statements: [lagStatement({ importedAt: FEBRUARY_29 + HOUR_MS })],
    });

    expect(
      landedLate.warnings.filter((warning) => warning.kind === "statementLag"),
    ).toEqual([
      {
        id: "statement-lag-src_kept",
        kind: "statementLag",
        sourceId: "src_kept",
        label: "Strike",
        count: null,
        sats: 700_000,
        checkedAt: FEBRUARY_29,
      },
    ]);
    expect(
      landedLate.warnings.filter(
        (warning) => warning.kind === "statementLagStale",
      ),
    ).toEqual([]);
    expect(landedLate.sats).toBe(1_500_000);
    expect(
      landedLate.breakdown.find((row) => row.sourceId === "src_kept"),
    ).toMatchObject({
      sats: 800_000,
      uncountedSats: 0,
      observedSats: 800_000,
      checkedAt: FEBRUARY_29,
    });
  });

  it("applies the unexplained exclusion when a statement landed after the check and the ledger still matches", () => {
    const events = [
      ...lagEvents().slice(0, 2),
      lagReceipt("evt_lag_receipt_one", FEBRUARY_20 + HOUR_MS, 100_000),
    ];
    const landedLate = deriveLag({
      events,
      statements: [lagStatement({ importedAt: FEBRUARY_29 + HOUR_MS })],
    });

    expect(
      landedLate.warnings.filter(
        (warning) => warning.kind === "statementLagUnexplained",
      ),
    ).toEqual([
      {
        id: "statement-lag-src_kept",
        kind: "statementLagUnexplained",
        sourceId: "src_kept",
        label: "Strike",
        count: null,
        sats: 700_000,
        checkedAt: FEBRUARY_29,
      },
    ]);
    expect(
      landedLate.warnings.filter(
        (warning) => warning.kind === "statementLagStale",
      ),
    ).toEqual([]);
    expect(landedLate.sats).toBe(900_000);
    expect(
      landedLate.breakdown.find((row) => row.sourceId === "src_kept"),
    ).toMatchObject({
      sats: 800_000,
      uncountedSats: 700_000,
      observedSats: 800_000,
      checkedAt: FEBRUARY_29,
    });
  });

  it("falls to the unexplained exclusion when more than 24 candidates exceed the cap", () => {
    const events = [
      ...lagEvents().slice(0, 2),
      ...Array.from({ length: 25 }, (_, index) =>
        lagReceipt(
          `evt_cap_receipt_${index}`,
          FEBRUARY_20 + (index + 1) * HOUR_MS,
          28_000,
        ),
      ),
    ];
    const snapshot = deriveLag({ events });

    expect(
      snapshot.warnings.filter(
        (warning) => warning.kind === "statementLagUnexplained",
      ),
    ).toEqual([
      {
        id: "statement-lag-src_kept",
        kind: "statementLagUnexplained",
        sourceId: "src_kept",
        label: "Strike",
        count: null,
        sats: 700_000,
        checkedAt: FEBRUARY_29,
      },
    ]);
    expect(
      snapshot.warnings.filter((warning) => warning.kind === "statementLag"),
    ).toEqual([]);
    expect(snapshot.sats).toBe(1_500_000);
    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_kept"),
    ).toMatchObject({
      sats: 800_000,
      uncountedSats: 700_000,
      observedSats: 800_000,
      checkedAt: FEBRUARY_29,
    });
  });

  it("warns the check is stale when the stored ledger figure no longer matches", () => {
    const mismatched = deriveLag({
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_499_999,
          currentSats: 800_000,
          availableSats: 800_000,
        }),
      ],
    });

    expect(
      mismatched.warnings.filter(
        (warning) => warning.kind === "statementLagStale",
      ),
    ).toEqual([
      {
        id: "statement-lag-stale-src_kept",
        kind: "statementLagStale",
        sourceId: "src_kept",
        label: "Strike",
        count: null,
        sats: null,
        checkedAt: FEBRUARY_29,
      },
    ]);
    expect(
      mismatched.warnings.filter((warning) =>
        ["statementLag", "statementLagUnexplained"].includes(warning.kind),
      ),
    ).toEqual([]);
    expect(mismatched.sats).toBe(2_200_000);
    expect(
      mismatched.breakdown.find((row) => row.sourceId === "src_kept"),
    ).toMatchObject({
      sats: 1_500_000,
      uncountedSats: 0,
      observedSats: 800_000,
      checkedAt: FEBRUARY_29,
    });

    const landedAndMismatched = deriveLag({
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_499_999,
          currentSats: 800_000,
          availableSats: 800_000,
        }),
      ],
      statements: [lagStatement({ importedAt: FEBRUARY_29 + HOUR_MS })],
    });

    expect(
      landedAndMismatched.warnings.filter(
        (warning) => warning.kind === "statementLagStale",
      ),
    ).toEqual([
      {
        id: "statement-lag-stale-src_kept",
        kind: "statementLagStale",
        sourceId: "src_kept",
        label: "Strike",
        count: null,
        sats: null,
        checkedAt: FEBRUARY_29,
      },
    ]);
    expect(
      landedAndMismatched.warnings.filter((warning) =>
        ["statementLag", "statementLagUnexplained"].includes(warning.kind),
      ),
    ).toEqual([]);
    expect(landedAndMismatched.sats).toBe(2_200_000);

    expect(
      deriveLag().warnings.filter(
        (warning) => warning.kind === "statementLagStale",
      ),
    ).toEqual([]);
  });

  it("warns stale once per source with a distinct id per source", () => {
    const coinbase = source({
      id: "src_coin",
      kind: "coinbase",
      label: "Coinbase",
    });
    const snapshot = deriveLag({
      events: [
        ...lagEvents(),
        makeLedgerEvent({
          id: "evt_coin_buy",
          occurredAt: JANUARY_10,
          settlementCurrency: "USD",
          sats: 500_000,
          amountMinor: 10_000,
          sourceId: "src_coin",
          sourceLabel: "Coinbase",
        }),
      ],
      sources: [source(), coinbase, coldWallet()],
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_499_999,
          currentSats: 800_000,
          availableSats: 800_000,
        }),
        makeReconciliationRecord({
          sourceId: "src_coin",
          checkedAt: FEBRUARY_29,
          ledgerSats: 499_999,
          currentSats: 100_000,
          availableSats: 100_000,
        }),
      ],
    });

    const stale = snapshot.warnings.filter(
      (warning) => warning.kind === "statementLagStale",
    );

    expect(stale.map((warning) => warning.id)).toEqual([
      "statement-lag-stale-src_kept",
      "statement-lag-stale-src_coin",
    ]);
    expect(new Set(stale.map((warning) => warning.id)).size).toBe(2);
  });

  it("warns the check is stale with no usable price point while the breakdown is empty", () => {
    const snapshot = deriveSnapshot({
      events: lagEvents(),
      prices: noUsablePrices(),
      groups: [],
      sources: [source(), coldWallet()],
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_499_999,
          currentSats: 800_000,
          availableSats: 800_000,
        }),
      ],
      statements: [lagStatement()],
    });

    expect(
      snapshot.warnings.filter(
        (warning) => warning.kind === "statementLagStale",
      ),
    ).toEqual([
      {
        id: "statement-lag-stale-src_kept",
        kind: "statementLagStale",
        sourceId: "src_kept",
        label: "Strike",
        count: null,
        sats: null,
        checkedAt: FEBRUARY_29,
      },
    ]);
    expect(
      snapshot.warnings.filter((warning) =>
        ["statementLag", "statementLagUnexplained"].includes(warning.kind),
      ),
    ).toEqual([]);
    expect(snapshot.breakdown).toEqual([]);
    expect(snapshot.totalValueMinor).toBeNull();
    expect(snapshot.sats).toBeNull();
    expect(snapshot.points).toEqual([]);
  });

  it("stays silent on the stale path for a never-positive difference, wallet and manual sources and a record-less source", () => {
    const manual = source({
      id: "src_manual",
      kind: "manual",
      label: "Manual",
    });
    const coinbase = source({
      id: "src_coin",
      kind: "coinbase",
      label: "Coinbase",
    });
    const snapshot = deriveLag({
      events: [
        ...lagEvents(),
        makeLedgerEvent({
          id: "evt_manual_buy",
          occurredAt: JANUARY_10,
          settlementCurrency: "USD",
          sats: 500_000,
          amountMinor: 10_000,
          sourceId: "src_manual",
          sourceLabel: "Manual",
        }),
        makeLedgerEvent({
          id: "evt_coin_buy",
          occurredAt: JANUARY_10,
          settlementCurrency: "USD",
          sats: 400_000,
          amountMinor: 8_000,
          sourceId: "src_coin",
          sourceLabel: "Coinbase",
        }),
      ],
      sources: [source(), coldWallet(), manual, coinbase],
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_499_999,
          currentSats: 1_600_000,
          availableSats: 1_600_000,
        }),
        makeReconciliationRecord({
          sourceId: "src_cold",
          checkedAt: FEBRUARY_29,
          ledgerSats: 699_999,
          currentSats: 0,
          availableSats: 0,
        }),
        makeReconciliationRecord({
          sourceId: "src_manual",
          checkedAt: FEBRUARY_29,
          ledgerSats: 499_999,
          currentSats: 0,
          availableSats: 0,
        }),
      ],
      statements: [],
    });

    expect(
      snapshot.warnings.filter((warning) =>
        warning.kind.startsWith("statementLag"),
      ),
    ).toEqual([]);
  });

  it("breakdown and warning agree on counted sats when the check is newer than the head price", () => {
    const snapshot = deriveSnapshot({
      events: [
        ...lagEvents().slice(0, 2),
        lagReceipt("evt_lag_receipt_one", FEBRUARY_20 + HOUR_MS, 100_000),
      ],
      prices: makePriceSeries({
        points: [
          makePricePoint(JANUARY_10, 60_000),
          makePricePoint(FEBRUARY_20, 60_000),
        ],
      }),
      groups: [],
      sources: [source(), coldWallet()],
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_500_000,
          currentSats: 800_000,
          availableSats: 800_000,
        }),
      ],
      statements: [lagStatement()],
    });

    expect(
      snapshot.warnings.filter(
        (warning) => warning.kind === "statementLagUnexplained",
      ),
    ).toEqual([
      {
        id: "statement-lag-src_kept",
        kind: "statementLagUnexplained",
        sourceId: "src_kept",
        label: "Strike",
        count: null,
        sats: 700_000,
        checkedAt: FEBRUARY_29,
      },
    ]);
    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_kept"),
    ).toMatchObject({
      sats: 800_000,
      uncountedSats: 700_000,
      observedSats: 800_000,
      checkedAt: FEBRUARY_29,
    });
    expect(snapshot.sats).toBe(900_000);
    expect(snapshot.points.at(-1)).toEqual({
      timestamp: FEBRUARY_20,
      valueMinor: 48_000,
    });
    expect(snapshot.totalValueMinor).toBe(54_000);
    expect(snapshot.gain?.valueMinor).toBe(54_000);
    expect(snapshot.breakdown.reduce((total, row) => total + row.sats, 0)).toBe(
      snapshot.sats,
    );
    expect(
      snapshot.breakdown.reduce((total, row) => total + row.valueMinor, 0),
    ).toBe(snapshot.totalValueMinor);

    const ordinary = deriveLag();

    expect(ordinary.totalValueMinor).toBe(92_250);
    expect(ordinary.totalValueMinor).toBe(ordinary.points.at(-1)?.valueMinor);
  });

  it("range change matches the price change when an unexplained check falls inside the 1D window", () => {
    const dayMs = 86_400_000;
    const head = FEBRUARY_29;
    const prices = makePriceSeries({
      points: [
        makePricePoint(head - dayMs, 60_000),
        makePricePoint(head, 55_000),
      ],
    });
    const snapshot = deriveSnapshot({
      events: lagEvents().slice(0, 2),
      prices,
      groups: [],
      sources: [source(), coldWallet()],
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: head - dayMs + HOUR_MS,
          ledgerSats: 1_500_000,
          currentSats: 800_000,
          availableSats: 800_000,
        }),
      ],
      statements: [],
    });
    const view = buildPortfolioRangeView(
      { currency: snapshot.currency, points: snapshot.points },
      "1D",
      head,
    );
    const priceChange = buildRangeView(prices, "1D", head).change;

    expect(view.points.map((point) => point.valueMinor)).toEqual([
      48_000, 44_000,
    ]);
    expect(view.change?.absolute).toBe(-4_000);
    expect(view.change?.percent).toBeCloseTo(
      priceChange?.percent ?? Number.NaN,
      12,
    );
  });

  it("excludes a coinbase-kind source through the identical unexplained path", () => {
    const coinbase = source({
      id: "src_coin",
      kind: "coinbase",
      label: "Coinbase",
    });
    const snapshot = deriveLag({
      events: [
        ...lagEvents("src_coin").slice(0, 2),
        lagReceipt("evt_lag_receipt_one", FEBRUARY_20 + HOUR_MS, 100_000),
      ],
      sources: [coinbase, coldWallet()],
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_coin",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_500_000,
          currentSats: 800_000,
          availableSats: 800_000,
        }),
      ],
      statements: [lagStatement({ sourceId: "src_coin", format: "coinbase" })],
    });

    expect(
      snapshot.warnings.filter(
        (warning) => warning.kind === "statementLagUnexplained",
      ),
    ).toEqual([
      expect.objectContaining({
        id: "statement-lag-src_coin",
        label: "Coinbase",
        sats: 700_000,
      }),
    ]);
    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_coin"),
    ).toMatchObject({
      sats: 800_000,
      uncountedSats: 700_000,
    });
  });

  it("excludes both overlap-refused sources from their own lots", () => {
    const coinbase = source({
      id: "src_coin",
      kind: "coinbase",
      label: "Coinbase",
    });
    const snapshot = deriveLag({
      events: [
        ...lagEvents().slice(0, 2),
        makeLedgerEvent({
          id: "evt_coin_buy_one",
          occurredAt: JANUARY_10,
          settlementCurrency: "USD",
          sats: 800_000,
          amountMinor: 16_000,
          sourceId: "src_coin",
          sourceLabel: "Coinbase",
        }),
        makeLedgerEvent({
          id: "evt_coin_buy_two",
          occurredAt: JANUARY_10,
          settlementCurrency: "USD",
          sats: 400_000,
          amountMinor: 8_000,
          sourceId: "src_coin",
          sourceLabel: "Coinbase",
        }),
        lagReceipt("evt_lag_receipt_one", FEBRUARY_20 + HOUR_MS, 300_000),
        lagReceipt("evt_lag_receipt_two", FEBRUARY_20 + 2 * HOUR_MS, 400_000),
      ],
      sources: [source(), coinbase, coldWallet()],
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_500_000,
          currentSats: 800_000,
          availableSats: 800_000,
        }),
        makeReconciliationRecord({
          sourceId: "src_coin",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_200_000,
          currentSats: 900_000,
          availableSats: 900_000,
        }),
      ],
      statements: [
        lagStatement(),
        lagStatement({ sourceId: "src_coin", format: "coinbase" }),
      ],
    });

    expect(
      snapshot.warnings
        .filter((warning) => warning.kind === "statementLagUnexplained")
        .map((warning) => [warning.sourceId, warning.sats]),
    ).toEqual([
      ["src_kept", 700_000],
      ["src_coin", 300_000],
    ]);
    expect(snapshot.sats).toBe(2_400_000);
    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_kept")?.sats,
    ).toBe(800_000);
    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_coin")?.sats,
    ).toBe(900_000);
    expect(snapshot.estimatedBySource[0]).toMatchObject({
      sourceId: "src_cold",
      statementPendingSats: 0,
    });
  });

  it("stays silent and uncorrected for wallet, manual and record-less sources", () => {
    const manual = source({
      id: "src_manual",
      kind: "manual",
      label: "Manual",
    });
    const snapshot = deriveLag({
      events: [
        lagReceipt("evt_lag_receipt_one", FEBRUARY_20 + HOUR_MS, 300_000),
        makeLedgerEvent({
          id: "evt_manual_buy",
          occurredAt: JANUARY_10,
          settlementCurrency: "USD",
          sats: 500_000,
          amountMinor: 10_000,
          sourceId: "src_manual",
          sourceLabel: "Manual",
        }),
      ],
      sources: [coldWallet(), manual],
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_cold",
          checkedAt: FEBRUARY_29,
          ledgerSats: 300_000,
          currentSats: 0,
          availableSats: 0,
        }),
        makeReconciliationRecord({
          sourceId: "src_manual",
          checkedAt: FEBRUARY_29,
          ledgerSats: 500_000,
          currentSats: 0,
          availableSats: 0,
        }),
      ],
      statements: [],
    });

    expect(
      snapshot.warnings.filter((warning) =>
        warning.kind.startsWith("statementLag"),
      ),
    ).toEqual([]);
    expect(snapshot.sats).toBe(800_000);
    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_manual"),
    ).toMatchObject({
      sats: 500_000,
      uncountedSats: 0,
    });
  });

  it("flows a coinbase-kind source through the same statement-lag path", () => {
    const coinbase = source({
      id: "src_coin",
      kind: "coinbase",
      label: "Coinbase",
    });
    const snapshot = deriveLag({
      events: lagEvents("src_coin"),
      sources: [coinbase, coldWallet()],
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_coin",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_500_000,
          currentSats: 800_000,
          availableSats: 800_000,
        }),
      ],
      statements: [lagStatement({ sourceId: "src_coin", format: "coinbase" })],
    });

    expect(
      snapshot.warnings.filter((warning) => warning.kind === "statementLag"),
    ).toEqual([
      {
        id: "statement-lag-src_coin",
        kind: "statementLag",
        sourceId: "src_coin",
        label: "Coinbase",
        count: null,
        sats: 700_000,
        checkedAt: FEBRUARY_29,
      },
    ]);
    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_coin")?.sats,
    ).toBe(800_000);
  });

  it("carries observed sats and checkedAt from the stored record onto its source's breakdown row", () => {
    const snapshot = deriveSnapshot({
      events: [
        ...bucketLog(),
        {
          ...makeLedgerEvent({
            id: "evt_residual",
            occurredAt: FEBRUARY_20,
            sats: 10_000,
            sourceId: null,
            sourceLabel: null,
          }),
          type: "unknownBasisAcquisition" as const,
          amountMinor: null,
          basisProvenance: "unknown" as const,
        },
      ],
      prices: makePriceSeries(),
      groups: [],
      sources: [source()],
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: CHECKED_AT,
          ledgerSats: 1_200_000,
          currentSats: 1_100_000,
          stacks: [
            { name: "Stack A", sats: 50_000 },
            { name: "Stack B", sats: 25_000 },
          ],
          pendingSats: 999_000,
          reservedSats: 888_000,
          outgoingSats: 777_000,
          availableSats: 666_000,
        }),
        makeReconciliationRecord({
          sourceId: "src_gone",
          checkedAt: CHECKED_AT,
          ledgerSats: 1_200_000,
          currentSats: 400_000,
          availableSats: 1_100_000,
        }),
        makeReconciliationRecord({
          sourceId: "src_missing",
          checkedAt: CHECKED_AT,
          ledgerSats: 1_200_000,
          currentSats: 123_000,
          availableSats: 1_100_000,
        }),
      ],
    });

    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_kept"),
    ).toMatchObject({ observedSats: 1_175_000, checkedAt: CHECKED_AT });
    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_gone"),
    ).toMatchObject({ observedSats: null, checkedAt: null });
    expect(
      snapshot.breakdown.find((row) => row.kind === "unknownBasis"),
    ).toMatchObject({ observedSats: null, checkedAt: null });
    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_missing"),
    ).toBeUndefined();
  });

  it("a dormant record observing zero sats shows zero, not absence", () => {
    const snapshot = deriveSnapshot({
      events: bucketLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [source()],
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: CHECKED_AT,
          ledgerSats: 1_199_999,
          currentSats: 0,
          availableSats: 0,
        }),
      ],
    });

    expect(
      snapshot.breakdown.find((row) => row.sourceId === "src_kept"),
    ).toMatchObject({
      sats: 1_200_000,
      uncountedSats: 0,
      observedSats: 0,
      checkedAt: CHECKED_AT,
    });
  });

  it("warns an unreconciled exchange source whose latest statement period end precedes an open basis-less wallet lot", () => {
    const snapshot = deriveLag({
      reconciliations: [],
      sources: [source({ label: "Renamed Strike" }), coldWallet()],
    });

    expect(
      snapshot.warnings.filter(
        (warning) => warning.kind === "statementLagUnreconciled",
      ),
    ).toEqual([
      {
        id: "statement-lag-unreconciled-src_kept",
        kind: "statementLagUnreconciled",
        sourceId: "src_kept",
        label: "Renamed Strike",
        count: null,
        sats: 700_000,
        checkedAt: null,
      },
    ]);
  });

  it("produces one unreconciled warning per qualifying source with a distinct id", () => {
    const snapshot = deriveLag({
      reconciliations: [],
      sources: [
        source(),
        source({ id: "src_other", label: "Coinbase", kind: "coinbase" }),
        coldWallet(),
      ],
      statements: [
        lagStatement(),
        lagStatement({ sourceId: "src_other", fileName: "other.csv" }),
      ],
    });
    const warnings = snapshot.warnings.filter(
      (warning) => warning.kind === "statementLagUnreconciled",
    );

    expect(warnings).toHaveLength(2);
    expect(new Set(warnings.map((warning) => warning.id)).size).toBe(2);
    expect(
      warnings.map((warning) => ({
        id: warning.id,
        sourceId: warning.sourceId,
        label: warning.label,
      })),
    ).toEqual([
      {
        id: "statement-lag-unreconciled-src_kept",
        sourceId: "src_kept",
        label: "Strike",
      },
      {
        id: "statement-lag-unreconciled-src_other",
        sourceId: "src_other",
        label: "Coinbase",
      },
    ]);
  });

  it("sums only the remaining sats of candidate basis-less wallet lots acquired after the period end", () => {
    const events: LedgerEvent[] = [
      lagReceipt("evt_candidate_partly_used", FEBRUARY_20 + HOUR_MS, 500_000),
      {
        ...makeLedgerEvent({
          id: "evt_candidate_disposal",
          occurredAt: FEBRUARY_20 + 2 * HOUR_MS,
          settlementCurrency: "USD",
          sats: 200_000,
          amountMinor: 4_000,
          sourceId: "src_cold",
          sourceLabel: "Cold storage",
        }),
        type: "disposal",
        basisProvenance: "recorded",
      },
      makeLedgerEvent({
        id: "evt_known_basis_wallet_lot",
        occurredAt: FEBRUARY_20 + 3 * HOUR_MS,
        settlementCurrency: "USD",
        sats: 100_000,
        amountMinor: 2_000,
        sourceId: "src_cold",
        sourceLabel: "Cold storage",
      }),
      {
        ...lagReceipt(
          "evt_manual_basisless_lot",
          FEBRUARY_20 + 4 * HOUR_MS,
          50_000,
        ),
        sourceId: "src_manual",
        sourceLabel: "Manual",
      },
    ];
    const snapshot = deriveLag({
      events,
      reconciliations: [],
      sources: [
        source(),
        coldWallet(),
        source({ id: "src_manual", kind: "manual", label: "Manual" }),
      ],
    });

    expect(
      snapshot.warnings.filter(
        (warning) => warning.kind === "statementLagUnreconciled",
      ),
    ).toEqual([
      {
        id: "statement-lag-unreconciled-src_kept",
        kind: "statementLagUnreconciled",
        sourceId: "src_kept",
        label: "Strike",
        count: null,
        sats: 300_000,
        checkedAt: null,
      },
    ]);
  });

  it("keeps the unreconciled warning silent for any reconciliation record and for wallet or manual sources", () => {
    const withZeroDifference = deriveLag({
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_kept",
          checkedAt: FEBRUARY_29,
          ledgerSats: 1_500_000,
          currentSats: 1_500_000,
          availableSats: 1_500_000,
        }),
      ],
    });
    const walletAndManual = deriveLag({
      reconciliations: [],
      sources: [
        source(),
        coldWallet(),
        source({ id: "src_manual", kind: "manual", label: "Manual" }),
      ],
      statements: [
        lagStatement({ sourceId: "src_cold", fileName: "cold.csv" }),
        lagStatement({ sourceId: "src_manual", fileName: "manual.csv" }),
      ],
    });

    expect(
      withZeroDifference.warnings.filter(
        (warning) => warning.kind === "statementLagUnreconciled",
      ),
    ).toEqual([]);
    expect(
      walletAndManual.warnings.filter(
        (warning) => warning.kind === "statementLagUnreconciled",
      ),
    ).toEqual([]);
  });

  it("keeps the unreconciled warning silent without a period end or without a later basis-less wallet lot", () => {
    const noStatements = deriveLag({ reconciliations: [], statements: [] });
    const nullPeriod = deriveLag({
      reconciliations: [],
      statements: [lagStatement({ period: null })],
    });
    const periodEndAtReceipt = deriveLag({
      reconciliations: [],
      statements: [
        lagStatement({
          period: {
            from: JANUARY_10,
            to: FEBRUARY_20 + 2 * HOUR_MS,
          },
        }),
      ],
    });
    const recordedWalletLot = deriveLag({
      reconciliations: [],
      events: [
        makeLedgerEvent({
          id: "evt_recorded_wallet_lot",
          occurredAt: FEBRUARY_20 + HOUR_MS,
          settlementCurrency: "USD",
          sats: 100_000,
          amountMinor: 2_000,
          sourceId: "src_cold",
          sourceLabel: "Cold storage",
        }),
      ],
    });
    const nonWalletBasislessLot = deriveLag({
      reconciliations: [],
      events: [
        {
          ...lagReceipt(
            "evt_exchange_basisless",
            FEBRUARY_20 + HOUR_MS,
            100_000,
          ),
          sourceId: "src_kept",
          sourceLabel: "Strike",
        },
      ],
    });
    const cases = [
      noStatements,
      nullPeriod,
      periodEndAtReceipt,
      recordedWalletLot,
      nonWalletBasislessLot,
    ];

    for (const snapshot of cases) {
      expect(
        snapshot.warnings.filter(
          (warning) => warning.kind === "statementLagUnreconciled",
        ),
      ).toEqual([]);
    }
  });

  it("keeps every snapshot figure unchanged by the unreconciled warning", () => {
    const reconciliations: ReconciliationRecord[] = [];
    const statements = [lagStatement()];
    const recordsBefore = structuredClone({ reconciliations, statements });
    const withWarning = deriveLag({ reconciliations, statements });
    const withoutWarning = deriveLag({
      reconciliations,
      statements: [],
    });

    expect(
      withWarning.warnings.some(
        (warning) => warning.kind === "statementLagUnreconciled",
      ),
    ).toBe(true);
    expect(
      withoutWarning.warnings.some(
        (warning) => warning.kind === "statementLagUnreconciled",
      ),
    ).toBe(false);
    expect(structuredClone({ reconciliations, statements })).toEqual(
      recordsBefore,
    );
    const { warnings: withWarnings, ...withFigures } = withWarning;
    const { warnings: withoutWarnings, ...withoutFigures } = withoutWarning;
    expect(withFigures).toEqual(withoutFigures);
    expect(
      withWarnings.filter(
        (warning) => warning.kind !== "statementLagUnreconciled",
      ),
    ).toEqual(withoutWarnings);
  });

  it("rows with no record keep today's breakdown exactly", () => {
    const without = deriveSnapshot({
      events: bucketLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [source()],
    });
    const withOrphan = deriveSnapshot({
      events: bucketLog(),
      prices: makePriceSeries(),
      groups: [],
      sources: [source()],
      reconciliations: [
        makeReconciliationRecord({
          sourceId: "src_missing",
          checkedAt: CHECKED_AT,
          ledgerSats: 1_200_000,
          currentSats: 1_100_000,
          availableSats: 1_100_000,
        }),
      ],
    });

    expect(withOrphan.breakdown).toEqual(without.breakdown);
    expect(
      withOrphan.breakdown.find((row) => row.sourceId === "src_kept"),
    ).toMatchObject({
      sats: 1_200_000,
      valueMinor: 73_800,
      currency: "USD",
      unknownBasisSats: 200_000,
      unknownBasisValueMinor: 12_300,
      observedSats: null,
      checkedAt: null,
    });
  });
});
