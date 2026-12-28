import {
  type LedgerEvent,
  PORTFOLIO_WARNING_KINDS,
  type PortfolioWarningKind,
  type SelfTransferInEvent,
  type SelfTransferOutEvent,
} from "@satbasis/core";
import { makeDemoSource } from "@satbasis/core/fixtures";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  derivePortfolioSnapshot,
  resetPreferences,
  setLastBackupAt,
} from "@/lib";
import { ledgerRepository } from "@/lib/db";
import { makeLedgerEvent, makePriceSeries } from "@/mocks";
import { createQueryWrapper } from "../../../test/query-wrapper";
import { useBackupWarnings } from "./use-backup-warnings";

const DAY_MS = 86_400_000;
const JANUARY_10 = Date.UTC(2024, 0, 10);
const JANUARY_20 = Date.UTC(2024, 0, 20);
const FEBRUARY_20 = Date.UTC(2024, 1, 20);
const FEBRUARY_29 = Date.UTC(2024, 1, 29);

const unpricedReceipt = () => ({
  ...makeLedgerEvent({
    id: "evt_unpriced",
    occurredAt: JANUARY_10,
    settlementCurrency: "USD",
  }),
  type: "unknownBasisAcquisition" as const,
  amountMinor: null,
  basisProvenance: "unknown" as const,
});

const pendingOutflow = (): SelfTransferOutEvent => ({
  id: "evt_pending",
  type: "selfTransferOut",
  occurredAt: JANUARY_20,
  updatedAt: JANUARY_20,
  settlementCurrency: "USD",
  sats: 300_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  pairingStatus: "pending",
  pairedEventId: null,
});

const dismissedOutflow = (): SelfTransferOutEvent => ({
  ...pendingOutflow(),
  id: "evt_dismissed",
  pairingStatus: "dismissed",
});

const unresolvedInbound = (): SelfTransferInEvent => ({
  id: "evt_unresolved_inbound",
  type: "selfTransferIn",
  occurredAt: JANUARY_20 + 60_000,
  updatedAt: JANUARY_20 + 60_000,
  settlementCurrency: "USD",
  sats: 150_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  pairingStatus: "pending",
  pairedEventId: null,
});

const walletPendingOutflow = (): SelfTransferOutEvent => ({
  ...pendingOutflow(),
  id: "evt_wallet_pending",
  sourceId: "src_cold",
  sourceLabel: "Cold storage",
});

const estimatedReceipt = (): LedgerEvent => ({
  ...makeLedgerEvent({
    id: "evt_estimated_receipt",
    occurredAt: JANUARY_10,
    settlementCurrency: "USD",
    sourceId: "src_cold",
    sourceLabel: "Cold storage",
  }),
  type: "unknownBasisAcquisition" as const,
  amountMinor: 9_000,
  basisProvenance: "estimated" as const,
  classification: null,
});

const producerLog = (): LedgerEvent[] => [
  unpricedReceipt(),
  pendingOutflow(),
  dismissedOutflow(),
  estimatedReceipt(),
  walletPendingOutflow(),
  unresolvedInbound(),
];

const FLOOR_TXID = "c3".repeat(32);

const underivedRows = () => [
  {
    id: `wallet_a:${FLOOR_TXID}:0`,
    walletId: "wallet_a",
    addressId: "wallet_a:0:0",
    txid: "f4".repeat(32),
    vout: 0,
    valueSats: 100_000,
    blockHeight: 800_000,
    blockTime: JANUARY_10,
    linkedEventId: null,
    spentByTxid: FLOOR_TXID,
    spentBlockHeight: 800_010,
    spentBlockTime: JANUARY_20,
    spentFeeSats: 500,
  },
  {
    id: `wallet_a:${FLOOR_TXID}:1`,
    walletId: "wallet_a",
    addressId: "wallet_a:0:0",
    txid: FLOOR_TXID,
    vout: 1,
    valueSats: 104_500,
    blockHeight: 800_010,
    blockTime: JANUARY_20,
    linkedEventId: null,
    spentByTxid: null,
    spentBlockHeight: null,
    spentBlockTime: null,
    spentFeeSats: null,
  },
];

beforeEach(async () => {
  resetPreferences();
  await ledgerRepository.clear();
  await ledgerRepository.upsertEvents(producerLog());
});

describe("portfolio warning producers", () => {
  it("produces every warning kind the contract declares", async () => {
    const lagReceipt = (id: string, occurredAt: number, sats: number) => ({
      ...makeLedgerEvent({
        id,
        occurredAt,
        settlementCurrency: "USD",
        sats,
        sourceId: "src_cold",
        sourceLabel: "Cold storage",
      }),
      type: "unknownBasisAcquisition" as const,
      amountMinor: null,
      basisProvenance: "unknown" as const,
      classification: null,
    });
    const produced = new Set<PortfolioWarningKind>(
      derivePortfolioSnapshot(
        {
          events: [
            ...producerLog(),
            makeLedgerEvent({
              id: "evt_lag_buy",
              occurredAt: JANUARY_10,
              settlementCurrency: "USD",
              sats: 1_500_000,
              amountMinor: 30_000,
              sourceId: "src_exchange",
              sourceLabel: "Strike",
            }),
            lagReceipt("evt_lag_receipt_one", FEBRUARY_20 + 3_600_000, 300_000),
            lagReceipt("evt_lag_receipt_two", FEBRUARY_20 + 7_200_000, 400_000),
            makeLedgerEvent({
              id: "evt_unexplained_buy",
              occurredAt: JANUARY_10,
              settlementCurrency: "USD",
              sats: 500_000,
              amountMinor: 10_000,
              sourceId: "src_exchange_unexplained",
              sourceLabel: "Strike unexplained",
            }),
            makeLedgerEvent({
              id: "evt_stale_buy",
              occurredAt: JANUARY_10,
              settlementCurrency: "USD",
              sats: 300_000,
              amountMinor: 6_000,
              sourceId: "src_exchange_stale",
              sourceLabel: "Strike stale",
            }),
          ],
          prices: makePriceSeries(),
          groups: [],
          reconciliations: [
            {
              sourceId: "src_exchange",
              checkedAt: FEBRUARY_29,
              ledgerSats: 1_500_000,
              currentSats: 800_000,
              pendingSats: 0,
              reservedSats: 0,
              outgoingSats: 0,
              availableSats: 800_000,
              stacks: [],
              exchangeDeposits: [],
            },
            {
              sourceId: "src_exchange_unexplained",
              checkedAt: FEBRUARY_29,
              ledgerSats: 500_000,
              currentSats: 0,
              pendingSats: 0,
              reservedSats: 0,
              outgoingSats: 0,
              availableSats: 0,
              stacks: [],
              exchangeDeposits: [],
            },
            {
              sourceId: "src_exchange_stale",
              checkedAt: FEBRUARY_29,
              ledgerSats: 299_999,
              currentSats: 100_000,
              pendingSats: 0,
              reservedSats: 0,
              outgoingSats: 0,
              availableSats: 100_000,
              stacks: [],
              exchangeDeposits: [],
            },
          ],
          statements: [
            {
              sourceId: "src_exchange",
              fileName: "statement.csv",
              format: "strike",
              importedAt: FEBRUARY_20,
              period: { from: JANUARY_10, to: FEBRUARY_20 },
              unrecognisedRows: [],
            },
            {
              sourceId: "src_exchange_lagging",
              fileName: "statement.csv",
              format: "strike",
              importedAt: FEBRUARY_20,
              period: { from: JANUARY_10, to: FEBRUARY_20 },
              unrecognisedRows: [],
            },
          ],
          sources: [
            makeDemoSource({ status: "error" }),
            makeDemoSource({
              id: "src_exchange",
              kind: "strike",
              label: "Strike",
              status: "active",
            }),
            makeDemoSource({
              id: "src_exchange_unexplained",
              kind: "strike",
              label: "Strike unexplained",
              status: "active",
            }),
            makeDemoSource({
              id: "src_exchange_stale",
              kind: "strike",
              label: "Strike stale",
              status: "active",
            }),
            makeDemoSource({
              id: "src_exchange_lagging",
              kind: "strike",
              label: "Strike lagging",
              status: "active",
            }),
            makeDemoSource({
              id: "src_cold",
              kind: "wallet",
              label: "Cold storage",
              status: "active",
            }),
          ],
          shortWalks: [
            {
              sourceId: "wallet_a",
              label: "Cold storage",
              unprovenChains: 1,
            },
          ],
          chainState: underivedRows(),
          unlinkedOutputs: [
            {
              sourceId: "wallet_a",
              label: "Cold storage",
              count: 1,
              sats: 12_000,
            },
          ],
        },
        Date.now(),
      ).warnings.map((warning) => warning.kind),
    );

    setLastBackupAt(Date.now() - 3 * DAY_MS);

    const { result } = renderHook(() => useBackupWarnings(), {
      wrapper: createQueryWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toHaveLength(1);
    });

    for (const warning of result.current) {
      produced.add(warning.kind);
    }

    expect(
      PORTFOLIO_WARNING_KINDS.filter((kind) => !produced.has(kind)),
    ).toEqual([]);
  });

  it("counts a dismissed outflow in the pending-outflow warning once", () => {
    const snapshot = derivePortfolioSnapshot(
      {
        events: producerLog(),
        prices: makePriceSeries(),
        groups: [],
        sources: [],
        chainState: [],
        unlinkedOutputs: [],
      },
      Date.now(),
    );

    expect(
      snapshot.warnings.find((warning) => warning.kind === "pendingOutflow"),
    ).toEqual({
      id: "pending-outflow",
      kind: "pendingOutflow",
      sourceId: null,
      label: null,
      count: 3,
      sats: null,
      checkedAt: null,
    });
  });
});
