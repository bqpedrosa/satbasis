import "fake-indexeddb/auto";
import {
  type ChainStateUtxo,
  LEDGER_EVENT_ID_NAMESPACE,
  makeLedgerEventId,
  readMovement,
  type SelfTransferInEvent,
  type SelfTransferOutEvent,
  type UnknownBasisAcquisitionEvent,
} from "@zk-sats/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeOutflow, makeUtxo, seedWallet } from "../../test/wallet-fixtures";
import { db } from "./client";
import {
  clear,
  clearChainState,
  deleteStoredLedgerEvent,
  listEvents,
  listUtxos,
  recordUtxos,
  recordWalletReceipts,
  upsertEvents,
} from "./index";

const WALLET = { id: "src_spend_cold", label: "Spend cold" };
const OTHER_WALLET = { id: "src_spend_paper", label: "Spend paper" };
const TXID = "aa".repeat(32);
const OTHER_TXID = "bb".repeat(32);
const SPEND_TXID = "cc".repeat(32);
const NOW = 1_700_100_000_000;
const SHARED = "shared-descriptor";
const OWN = "own-descriptor";

const walletSources = (
  ...entries: readonly { id: string; descriptor: string; createdAt: number }[]
) =>
  entries.map((entry) => ({
    sourceId: entry.id,
    descriptor: entry.descriptor,
    createdAt: entry.createdAt,
  }));

const spendOutflowId = (walletId: string, txid: string): string =>
  makeLedgerEventId(
    LEDGER_EVENT_ID_NAMESPACE.walletSpend,
    `${walletId}:${txid}`,
  );

const receiptIdFor = (txid: string, vout: number): string =>
  makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.wallet, `${txid}:${vout}`);

const spentRow = (
  walletId: string,
  overrides: Partial<ChainStateUtxo> = {},
): ChainStateUtxo =>
  makeUtxo(walletId, TXID, 0, {
    valueSats: 120_000,
    spentByTxid: SPEND_TXID,
    spentBlockHeight: 800_010,
    spentBlockTime: 1_700_000_060_000,
    spentFeeSats: 1_000,
    ...overrides,
  });

const destinationRow = (
  walletId: string,
  valueSats: number,
  overrides: Partial<ChainStateUtxo> = {},
): ChainStateUtxo =>
  makeUtxo(walletId, SPEND_TXID, 0, {
    valueSats,
    blockHeight: 800_010,
    blockTime: 1_700_000_060_000,
    ...overrides,
  });

const fundingReceipt = (
  walletId: string,
  row: ChainStateUtxo,
): UnknownBasisAcquisitionEvent => ({
  id: receiptIdFor(row.txid, row.vout),
  type: "unknownBasisAcquisition",
  occurredAt: row.blockTime ?? 0,
  updatedAt: 1_600_000_000_000,
  settlementCurrency: "USD",
  sats: row.valueSats,
  feeSats: null,
  description: null,
  note: null,
  sourceId: walletId,
  sourceLabel: walletId,
  counterparty: null,
  externalId: `${row.txid}:${row.vout}`,
  txid: row.txid,
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
});

const seedPriorScanWallet = async (
  walletId: string,
  rows: readonly ChainStateUtxo[],
): Promise<void> => {
  await seedWallet(walletId, rows);
  const spendTxids = new Set(
    rows.flatMap((row) => (row.spentByTxid === null ? [] : [row.spentByTxid])),
  );

  await upsertEvents(
    rows
      .filter((row) => !spendTxids.has(row.txid))
      .map((row) => fundingReceipt(walletId, row)),
  );
};

const recordFor = (
  walletId: string,
  label: string,
  sources: ReturnType<typeof walletSources> = [],
) =>
  recordWalletReceipts({
    sourceId: walletId,
    sourceLabel: label,
    settlementCurrency: "USD",
    now: NOW,
    walletSources: sources,
  });

beforeEach(async () => {
  await db.open();
  await clear();
  await clearChainState();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("recordWalletReceipts: a wallet's spend", () => {
  it("C4, C15 — writes the pending outflow a stored spend supports", async () => {
    await seedPriorScanWallet(WALLET.id, [spentRow(WALLET.id)]);

    const written = await recordFor(
      WALLET.id,
      WALLET.label,
      walletSources({ id: WALLET.id, descriptor: OWN, createdAt: 1 }),
    );
    const events = await listEvents();
    const outflow = events.find(
      (event) => event.id === spendOutflowId(WALLET.id, SPEND_TXID),
    );

    expect(written).toBe(0);
    expect(outflow).toEqual({
      id: spendOutflowId(WALLET.id, SPEND_TXID),
      type: "selfTransferOut",
      occurredAt: 1_700_000_060_000,
      updatedAt: NOW,
      settlementCurrency: "USD",
      sats: 120_000,
      feeSats: 1_000,
      description: null,
      note: null,
      sourceId: WALLET.id,
      sourceLabel: WALLET.label,
      counterparty: null,
      externalId: `${WALLET.id}:${SPEND_TXID}`,
      txid: SPEND_TXID,
      pairingStatus: "pending",
      pairedEventId: null,
    });
  });

  it("C9 — writes nothing on a second pass and never rewrites the event", async () => {
    await seedPriorScanWallet(WALLET.id, [spentRow(WALLET.id)]);

    await recordFor(WALLET.id, WALLET.label);
    const first = await listEvents();
    await recordFor(WALLET.id, WALLET.label);
    const events = await listEvents();

    expect(events).toHaveLength(2);
    expect(events).toEqual(first);
  });

  it("re-creates a deleted spend outflow on the next pass", async () => {
    await seedPriorScanWallet(WALLET.id, [spentRow(WALLET.id)]);
    await recordFor(WALLET.id, WALLET.label);

    const outflowId = spendOutflowId(WALLET.id, SPEND_TXID);

    expect(await deleteStoredLedgerEvent(outflowId)).toBe(true);
    expect((await listEvents()).some((event) => event.id === outflowId)).toBe(
      false,
    );

    await recordFor(WALLET.id, WALLET.label);

    expect(await listEvents()).toHaveLength(2);
    expect(
      (await listEvents()).find((event) => event.id === outflowId),
    ).toMatchObject({
      type: "selfTransferOut",
      sats: 120_000,
      txid: SPEND_TXID,
      sourceId: WALLET.id,
      sourceLabel: WALLET.label,
    });
  });

  it("C2 — writes nothing for an unconfirmed spend and one event once it is confirmed", async () => {
    await seedPriorScanWallet(WALLET.id, [
      spentRow(WALLET.id, { spentBlockHeight: null, spentBlockTime: null }),
    ]);

    await recordFor(WALLET.id, WALLET.label);

    expect((await listEvents()).map((event) => event.id)).not.toContain(
      spendOutflowId(WALLET.id, SPEND_TXID),
    );

    await recordUtxos([
      spentRow(WALLET.id, {
        spentBlockHeight: 800_010,
        spentBlockTime: 1_700_000_060_000,
      }),
    ]);
    await recordFor(WALLET.id, WALLET.label);

    expect(await listEvents()).toHaveLength(2);
  });

  it("C7 — writes the destination receipt and pairs the pure self-spend", async () => {
    await seedPriorScanWallet(WALLET.id, [
      spentRow(WALLET.id),
      destinationRow(WALLET.id, 119_000),
    ]);

    await recordFor(WALLET.id, WALLET.label);

    const events = await listEvents();
    const outflow = events.find(
      (event) => event.id === spendOutflowId(WALLET.id, SPEND_TXID),
    );
    const receipt = events.find(
      (event) => event.id === receiptIdFor(SPEND_TXID, 0),
    );

    expect(outflow).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: receipt?.id,
    });
    expect(receipt).toMatchObject({
      type: "selfTransferIn",
      pairingStatus: "paired",
      pairedEventId: outflow?.id,
    });
    expect(await listUtxos(WALLET.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          txid: SPEND_TXID,
          vout: 0,
          linkedEventId: receipt?.id,
        }),
      ]),
    );
  });

  it("C31 — writes no receipt for the change of a spend to a third party", async () => {
    const change = makeUtxo(WALLET.id, SPEND_TXID, 1, {
      valueSats: 69_000,
      blockHeight: 800_010,
      blockTime: 1_700_000_060_000,
    });

    await seedPriorScanWallet(WALLET.id, [spentRow(WALLET.id), change]);
    await recordFor(WALLET.id, WALLET.label);

    const events = await listEvents();
    const outflow = events.find(
      (event) => event.id === spendOutflowId(WALLET.id, SPEND_TXID),
    );

    expect(outflow?.sats).toBe(51_000);
    expect(events.map((event) => event.id)).not.toContain(
      receiptIdFor(SPEND_TXID, 1),
    );
  });

  it("C1, C2 — records the sats that left the wallet and pairs the destination", async () => {
    const change = makeUtxo(WALLET.id, SPEND_TXID, 1, {
      valueSats: 69_000,
      blockHeight: 800_010,
      blockTime: 1_700_000_060_000,
    });
    const destination = destinationRow(OTHER_WALLET.id, 50_000);
    const sources = walletSources(
      { id: WALLET.id, descriptor: OWN, createdAt: 1 },
      { id: OTHER_WALLET.id, descriptor: SHARED, createdAt: 2 },
    );

    await seedPriorScanWallet(WALLET.id, [spentRow(WALLET.id), change]);
    await seedPriorScanWallet(OTHER_WALLET.id, [destination]);
    await recordFor(WALLET.id, WALLET.label, sources);
    await recordFor(OTHER_WALLET.id, OTHER_WALLET.label, sources);

    const events = await listEvents();
    const outflow = events.find(
      (event) => event.id === spendOutflowId(WALLET.id, SPEND_TXID),
    );
    const receipt = events.find(
      (event) => event.id === receiptIdFor(SPEND_TXID, 0),
    );

    expect(outflow).toMatchObject({
      sats: 51_000,
      feeSats: 1_000,
      pairingStatus: "paired",
      pairedEventId: receipt?.id,
    });
    expect(receipt).toMatchObject({
      type: "selfTransferIn",
      pairingStatus: "paired",
      pairedEventId: outflow?.id,
    });
    expect(await listUtxos(OTHER_WALLET.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          txid: SPEND_TXID,
          vout: 0,
          linkedEventId: receipt?.id,
        }),
      ]),
    );
    expect(await listUtxos(WALLET.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          txid: SPEND_TXID,
          vout: 1,
          linkedEventId: null,
        }),
      ]),
    );
  });

  it("C6 — invents no outflow when the stored rows carry no fee", async () => {
    await seedPriorScanWallet(WALLET.id, [
      spentRow(WALLET.id, { spentFeeSats: null }),
    ]);

    await recordFor(WALLET.id, WALLET.label);

    expect(
      (await listEvents()).some(
        (event) => event.id === spendOutflowId(WALLET.id, SPEND_TXID),
      ),
    ).toBe(false);
  });

  it("C35 — a cross-descriptor co-spend writes one outflow per wallet carrying the fee", async () => {
    await seedPriorScanWallet(WALLET.id, [
      spentRow(WALLET.id, { valueSats: 40_000 }),
    ]);
    await seedPriorScanWallet(OTHER_WALLET.id, [
      spentRow(OTHER_WALLET.id, { valueSats: 60_000 }),
    ]);
    const sources = walletSources(
      { id: WALLET.id, descriptor: OWN, createdAt: 1 },
      { id: OTHER_WALLET.id, descriptor: SHARED, createdAt: 2 },
    );

    await recordFor(WALLET.id, WALLET.label, sources);
    await recordFor(OTHER_WALLET.id, OTHER_WALLET.label, sources);

    const events = await listEvents();
    const outflows = events.filter((event) =>
      event.id.startsWith("")
        ? event.type === "selfTransferOut" && event.txid === SPEND_TXID
        : false,
    );

    expect(outflows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: spendOutflowId(WALLET.id, SPEND_TXID),
          sats: 40_000,
          feeSats: 1_000,
        }),
        expect.objectContaining({
          id: spendOutflowId(OTHER_WALLET.id, SPEND_TXID),
          sats: 60_000,
          feeSats: 1_000,
        }),
      ]),
    );
    expect(outflows).toHaveLength(2);
  });

  it("C5 — reads one fee for the co-spend's two outflows once a receipt shares the transaction", async () => {
    await seedPriorScanWallet(WALLET.id, [
      spentRow(WALLET.id, { valueSats: 40_000 }),
    ]);
    await seedPriorScanWallet(OTHER_WALLET.id, [
      spentRow(OTHER_WALLET.id, { valueSats: 60_000 }),
    ]);
    const sources = walletSources(
      { id: WALLET.id, descriptor: OWN, createdAt: 1 },
      { id: OTHER_WALLET.id, descriptor: SHARED, createdAt: 2 },
    );

    await recordFor(WALLET.id, WALLET.label, sources);
    await recordFor(OTHER_WALLET.id, OTHER_WALLET.label, sources);

    const outflows = (await listEvents()).filter(
      (event): event is SelfTransferOutEvent =>
        event.type === "selfTransferOut" && event.txid === SPEND_TXID,
    );
    const receipt: SelfTransferInEvent = {
      id: receiptIdFor(SPEND_TXID, 2),
      type: "selfTransferIn",
      occurredAt: 1_700_000_060_000,
      updatedAt: NOW,
      settlementCurrency: "USD",
      sats: 99_000,
      feeSats: null,
      description: null,
      note: null,
      sourceId: "src_spend_third",
      sourceLabel: "Spend third",
      counterparty: null,
      externalId: `${SPEND_TXID}:2`,
      txid: SPEND_TXID,
      pairingStatus: "pending",
      pairedEventId: null,
    };

    expect(readMovement([...outflows, receipt])).toEqual({
      outcome: "accepted",
      outflowSats: 100_000,
      outflowNetSats: 99_000,
      inflowSats: 99_000,
      unplacedSats: 0,
    });
  });

  it("C41, C43 — two sources over one descriptor write one outflow", async () => {
    await seedPriorScanWallet(WALLET.id, [
      spentRow(WALLET.id, { valueSats: 40_000 }),
    ]);
    await seedPriorScanWallet(OTHER_WALLET.id, [
      spentRow(OTHER_WALLET.id, { valueSats: 40_000 }),
    ]);
    const sources = walletSources(
      { id: OTHER_WALLET.id, descriptor: SHARED, createdAt: 2 },
      { id: WALLET.id, descriptor: SHARED, createdAt: 1 },
    );

    await recordFor(OTHER_WALLET.id, OTHER_WALLET.label, sources);
    await recordFor(WALLET.id, WALLET.label, sources);

    const events = await listEvents();

    expect(
      events
        .filter((event) => event.type === "selfTransferOut")
        .map((event) => event.id),
    ).toEqual([spendOutflowId(WALLET.id, SPEND_TXID)]);
  });

  it("C44 — does not rewrite a removed source's movement under the remaining id", async () => {
    await upsertEvents([
      makeOutflow({
        id: spendOutflowId("src_gone", SPEND_TXID),
        sourceId: "src_gone",
        sourceLabel: "Removed",
        externalId: `src_gone:${SPEND_TXID}`,
        txid: SPEND_TXID,
      }),
    ]);
    await seedPriorScanWallet(WALLET.id, [spentRow(WALLET.id)]);

    await recordFor(
      WALLET.id,
      WALLET.label,
      walletSources({ id: WALLET.id, descriptor: SHARED, createdAt: 1 }),
    );

    const events = await listEvents();

    expect(events.map((event) => event.id)).not.toContain(
      spendOutflowId(WALLET.id, SPEND_TXID),
    );
    expect(
      events.find(
        (event) => event.id === spendOutflowId("src_gone", SPEND_TXID),
      ),
    ).toMatchObject({ sourceId: "src_gone" });
  });

  it("C14 — two wallets spending into each other end paired, and a re-scan writes nothing", async () => {
    const ab = "d1".repeat(32);
    const ba = "d2".repeat(32);
    const sources = walletSources(
      { id: WALLET.id, descriptor: OWN, createdAt: 1 },
      { id: OTHER_WALLET.id, descriptor: SHARED, createdAt: 2 },
    );

    await seedPriorScanWallet(WALLET.id, [
      makeUtxo(WALLET.id, TXID, 0, {
        valueSats: 100_000,
        spentByTxid: ab,
        spentBlockHeight: 800_010,
        spentBlockTime: 1_700_000_060_000,
        spentFeeSats: 1_000,
      }),
      makeUtxo(WALLET.id, ba, 0, {
        valueSats: 98_000,
        blockHeight: 800_020,
        blockTime: 1_700_000_120_000,
      }),
    ]);
    await seedPriorScanWallet(OTHER_WALLET.id, [
      makeUtxo(OTHER_WALLET.id, OTHER_TXID, 0, {
        valueSats: 100_000,
        spentByTxid: ba,
        spentBlockHeight: 800_020,
        spentBlockTime: 1_700_000_120_000,
        spentFeeSats: 1_000,
      }),
      makeUtxo(OTHER_WALLET.id, ab, 0, {
        valueSats: 99_000,
        blockHeight: 800_010,
        blockTime: 1_700_000_060_000,
      }),
    ]);

    await recordFor(WALLET.id, WALLET.label, sources);
    await recordFor(OTHER_WALLET.id, OTHER_WALLET.label, sources);
    await recordFor(WALLET.id, WALLET.label, sources);
    await recordFor(OTHER_WALLET.id, OTHER_WALLET.label, sources);
    const events = await listEvents();
    const ids = events.map((event) => event.id);
    const outflowOf = (walletId: string, txid: string) =>
      events.find((event) => event.id === spendOutflowId(walletId, txid));

    expect(
      events.filter((event) => event.type === "selfTransferOut"),
    ).toHaveLength(2);
    expect(outflowOf(WALLET.id, ab)).toMatchObject({
      pairingStatus: "paired",
    });
    expect(outflowOf(OTHER_WALLET.id, ba)).toMatchObject({
      pairingStatus: "paired",
    });

    await recordFor(WALLET.id, WALLET.label, sources);
    await recordFor(OTHER_WALLET.id, OTHER_WALLET.label, sources);

    expect((await listEvents()).map((event) => event.id)).toEqual(ids);
  });
});
