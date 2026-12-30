import "fake-indexeddb/auto";
import {
  type AcquisitionEvent,
  type ChainStateUtxo,
  computeLots,
  deriveWalletChains,
  FIFO_LOT_STRATEGY,
  LEDGER_EVENT_ID_NAMESPACE,
  type LedgerEvent,
  makeLedgerEventId,
  type PriceSeries,
  resolveEstimatedBasis,
  type SelfTransferInEvent,
  type Source,
  type UnknownBasisAcquisitionEvent,
  validateDescriptor,
} from "@satbasis/core";
import {
  DEMO_BIP44_XPUB_DESCRIPTOR,
  DEMO_BIP49_YPUB_DESCRIPTOR,
  DEMO_BIP86_XPUB_DESCRIPTOR,
  DEMO_WALLET_DESCRIPTOR,
  makeDemoSource,
} from "@satbasis/core/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { derivePortfolioSnapshot } from "@/lib";
import {
  buildLedgerMovements,
  isTransferWithoutRecordedCounterpart,
} from "../../app/(app)/activity/_lib/activity";
import {
  BLOCK_TIME,
  makeOutflow,
  makeUtxo,
  OLD_NOW,
  seedProvenGap,
  seedWallet,
  VALUE_SATS,
} from "../../test/wallet-fixtures";
import { db } from "./client";
import {
  classifyStoredLedgerEvent,
  clear,
  clearChainState,
  clearSources,
  deleteStoredLedgerEvent,
  listDeletedEvents,
  listEvents,
  listGroups,
  listSources,
  listUtxos,
  listWalletDescriptors,
  queryEventPage,
  recordUtxos,
  recordWalletReceipts,
  saveWalletSource,
  upsertEvents,
  upsertSources,
} from "./index";

const WALLET = { id: "src_ledger_cold", label: "Ledger cold" };
const OTHER_WALLET = { id: "src_ledger_cold_two", label: "Ledger cold two" };
const TXID = "aa".repeat(32);
const OTHER_TXID = "bb".repeat(32);
const NOW = 1_700_100_000_000;
const prices: PriceSeries = {
  currency: "USD",
  points: [
    { timestamp: BLOCK_TIME - 60_000, price: 60_000 },
    { timestamp: BLOCK_TIME + 86_400_000, price: 61_000 },
  ],
};

const receiptIdFor = (utxo: ChainStateUtxo): string =>
  makeLedgerEventId(
    LEDGER_EVENT_ID_NAMESPACE.wallet,
    `${utxo.txid}:${utxo.vout}`,
  );

const makeStoredReceipt = (
  utxo: ChainStateUtxo,
  overrides: Partial<UnknownBasisAcquisitionEvent> = {},
): UnknownBasisAcquisitionEvent => ({
  id: receiptIdFor(utxo),
  type: "unknownBasisAcquisition",
  occurredAt: utxo.blockTime ?? 0,
  updatedAt: OLD_NOW,
  settlementCurrency: "EUR",
  sats: utxo.valueSats,
  feeSats: null,
  description: null,
  note: null,
  sourceId: WALLET.id,
  sourceLabel: WALLET.label,
  counterparty: null,
  externalId: `${utxo.txid}:${utxo.vout}`,
  txid: utxo.txid,
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
  ...overrides,
});

const makeAcquisition = (id: string, occurredAt: number): AcquisitionEvent => ({
  id,
  type: "acquisition",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "USD",
  sats: 1_000,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor: 1_000,
  basisProvenance: "recorded",
  classification: null,
});

const byId = (events: readonly LedgerEvent[], id: string): LedgerEvent => {
  const event = events.find((candidate) => candidate.id === id);

  if (event === undefined) {
    throw new Error(`no event with the id ${id}`);
  }

  return event;
};

const record = (
  overrides: Partial<Parameters<typeof recordWalletReceipts>[0]> = {},
) =>
  recordWalletReceipts({
    sourceId: WALLET.id,
    sourceLabel: WALLET.label,
    settlementCurrency: "USD",
    now: NOW,
    walletSources: [],
    ...overrides,
  });

const makeWalletSource = (overrides: Partial<Source> = {}): Source =>
  makeDemoSource({
    id: WALLET.id,
    kind: "wallet",
    label: WALLET.label,
    lastSyncedAt: NOW,
    ...overrides,
  });

beforeEach(async () => {
  await db.open();
  await clear();
  await clearChainState();
  await clearSources();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("recordWalletReceipts", () => {
  it("C1, C3, C4, C5, C6 — writes an unmatched output as one unknown-basis receipt", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);

    await seedWallet(WALLET.id, [output]);
    await record();

    const events = await listEvents();

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      id: makeLedgerEventId("wallet", `${TXID}:0`),
      type: "unknownBasisAcquisition",
      sourceId: WALLET.id,
      sourceLabel: WALLET.label,
      externalId: `${TXID}:0`,
      txid: TXID,
      sats: VALUE_SATS,
      feeSats: null,
      amountMinor: null,
      basisProvenance: "unknown",
      classification: null,
      description: null,
      note: null,
      counterparty: null,
    });
  });

  it("C15 — writes the outpoint's own id for a history-discovered output", async () => {
    await seedWallet(WALLET.id, [
      makeUtxo(WALLET.id, TXID, 0, {
        blockHeight: 700_000,
        blockTime: 1_690_000_000_000,
      }),
    ]);
    await record();

    const events = await listEvents();

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      id: makeLedgerEventId("wallet", `${TXID}:0`),
      externalId: `${TXID}:0`,
      txid: TXID,
      occurredAt: 1_690_000_000_000,
    });
  });

  it("C16 — writes one wallet-scoped outflow per spending transaction", async () => {
    const SPENDING_TXID = "cc".repeat(32);
    const spend = {
      spentByTxid: SPENDING_TXID,
      spentBlockHeight: 700_030,
      spentBlockTime: 1_690_000_300_000,
      spentFeeSats: 1_000,
    };

    await seedWallet(WALLET.id, [
      makeUtxo(WALLET.id, TXID, 0, spend),
      makeUtxo(WALLET.id, OTHER_TXID, 1, spend),
    ]);
    await record();

    const events = await listEvents();
    const outflows = events.filter((event) => event.type === "selfTransferOut");

    expect(outflows).toEqual([
      expect.objectContaining({
        id: makeLedgerEventId(
          LEDGER_EVENT_ID_NAMESPACE.walletSpend,
          `${WALLET.id}:${SPENDING_TXID}`,
        ),
        sats: VALUE_SATS * 2,
        feeSats: 1_000,
        occurredAt: 1_690_000_300_000,
        txid: SPENDING_TXID,
        sourceId: WALLET.id,
        sourceLabel: WALLET.label,
        pairingStatus: "pending",
        pairedEventId: null,
      }),
    ]);
  });

  it("pairs a pending inflow with the batch's new outflow by transaction hash", async () => {
    const SPENDING_TXID = "cc".repeat(32);
    const spend = {
      spentByTxid: SPENDING_TXID,
      spentBlockHeight: 700_030,
      spentBlockTime: 1_690_000_300_000,
      spentFeeSats: 1_000,
    };
    const pendingInflow: SelfTransferInEvent = {
      id: "evt_wallet_batch_inflow",
      type: "selfTransferIn",
      occurredAt: 1_690_000_300_500,
      updatedAt: OLD_NOW,
      settlementCurrency: "USD",
      sats: 200_000,
      feeSats: null,
      description: null,
      note: null,
      sourceId: "src_strike",
      sourceLabel: "Strike",
      counterparty: null,
      externalId: "strike_batch_inflow",
      txid: SPENDING_TXID,
      pairingStatus: "pending",
      pairedEventId: null,
    };

    await seedWallet(WALLET.id, [
      makeUtxo(WALLET.id, TXID, 0, spend),
      makeUtxo(WALLET.id, OTHER_TXID, 1, spend),
    ]);
    await upsertEvents([pendingInflow]);
    await record();

    const events = await listEvents();
    const outflow = events.find(
      (event) =>
        event.type === "selfTransferOut" && event.txid === SPENDING_TXID,
    );
    const inflow = events.find((event) => event.id === pendingInflow.id);

    if (
      outflow?.type !== "selfTransferOut" ||
      inflow?.type !== "selfTransferIn"
    ) {
      throw new Error("the wallet batch should write one outflow");
    }

    expect(outflow).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: pendingInflow.id,
      updatedAt: NOW,
    });
    expect(inflow).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: outflow.id,
      updatedAt: NOW,
    });
  });

  it("leaves both pending when the wallet batch inflow's movement is refused", async () => {
    const SPENDING_TXID = "dd".repeat(32);
    const spend = {
      spentByTxid: SPENDING_TXID,
      spentBlockHeight: 700_030,
      spentBlockTime: 1_690_000_300_000,
      spentFeeSats: 1_000,
    };
    const pendingInflow: SelfTransferInEvent = {
      id: "evt_wallet_batch_refused",
      type: "selfTransferIn",
      occurredAt: 1_690_000_300_500,
      updatedAt: OLD_NOW,
      settlementCurrency: "USD",
      sats: 240_000,
      feeSats: null,
      description: null,
      note: null,
      sourceId: "src_strike",
      sourceLabel: "Strike",
      counterparty: null,
      externalId: "strike_batch_refused",
      txid: SPENDING_TXID,
      pairingStatus: "pending",
      pairedEventId: null,
    };

    await seedWallet(WALLET.id, [
      makeUtxo(WALLET.id, TXID, 0, spend),
      makeUtxo(WALLET.id, OTHER_TXID, 1, spend),
    ]);
    await upsertEvents([pendingInflow]);
    await record();

    const events = await listEvents();
    const outflow = events.find(
      (event) =>
        event.type === "selfTransferOut" && event.txid === SPENDING_TXID,
    );
    const inflow = events.find((event) => event.id === pendingInflow.id);

    expect(outflow).toMatchObject({
      pairingStatus: "pending",
      pairedEventId: null,
    });
    expect(inflow).toEqual(pendingInflow);
  });

  it("C17 — writes no receipt for a change output of the wallet's own spend", async () => {
    const SPENDING_TXID = "cc".repeat(32);

    await seedWallet(WALLET.id, [
      makeUtxo(WALLET.id, TXID, 0, {
        spentByTxid: SPENDING_TXID,
        spentBlockHeight: 700_030,
        spentBlockTime: 1_690_000_300_000,
        spentFeeSats: 1_000,
      }),
      makeUtxo(WALLET.id, SPENDING_TXID, 1, {
        valueSats: 69_000,
        blockHeight: 700_030,
        blockTime: 1_690_000_300_000,
      }),
    ]);
    await record();

    const events = await listEvents();
    const change = (await listUtxos(WALLET.id)).find(
      (row) => row.txid === SPENDING_TXID,
    );

    expect(
      events.filter(
        (event) =>
          event.id === makeLedgerEventId("wallet", `${SPENDING_TXID}:1`),
      ),
    ).toEqual([]);
    expect(change?.linkedEventId).toBeNull();
  });

  it("returns the number of decisions it wrote, and zero for a repeat scan", async () => {
    await seedWallet(WALLET.id, [makeUtxo(WALLET.id, TXID, 0)]);

    await expect(record()).resolves.toBe(1);
    await expect(record()).resolves.toBe(0);
  });

  it("C2 — dates the receipt by the stored block time and stamps the pass's now", async () => {
    await seedWallet(WALLET.id, [makeUtxo(WALLET.id, TXID, 0)]);
    await record();

    expect(
      byId(await listEvents(), receiptIdFor(makeUtxo(WALLET.id, TXID, 0))),
    ).toMatchObject({ occurredAt: BLOCK_TIME, updatedAt: NOW });
  });

  it("C7 — creates the receipt in the currency in force and never rewrites it", async () => {
    const first = makeUtxo(WALLET.id, TXID, 0);
    const second = makeUtxo(WALLET.id, OTHER_TXID, 1, {
      blockTime: BLOCK_TIME - 60_000,
    });

    await seedWallet(WALLET.id, [first]);
    await record({ settlementCurrency: "EUR" });
    await seedWallet(WALLET.id, [first, second]);
    await record({ settlementCurrency: "USD" });

    const events = await listEvents();

    expect(byId(events, receiptIdFor(first))).toMatchObject({
      settlementCurrency: "EUR",
    });
    expect(byId(events, receiptIdFor(second))).toMatchObject({
      settlementCurrency: "USD",
    });
  });

  it("C8 — writes nothing for an unconfirmed output and treats zero as a real height and time", async () => {
    const noHeight = makeUtxo(WALLET.id, TXID, 0, { blockHeight: null });
    const noTime = makeUtxo(WALLET.id, OTHER_TXID, 1, { blockTime: null });

    await seedWallet(WALLET.id, [noHeight, noTime]);
    await record();

    expect(await listEvents()).toEqual([]);

    const genesis = makeUtxo(WALLET.id, OTHER_TXID, 2, {
      blockHeight: 0,
      blockTime: 0,
    });

    await seedWallet(WALLET.id, [genesis]);
    await record();

    expect(byId(await listEvents(), receiptIdFor(genesis))).toMatchObject({
      occurredAt: 0,
      type: "unknownBasisAcquisition",
    });
  });

  it("C9 — reads only the named wallet's rows and leaves the other wallet's rows alone", async () => {
    const mine = makeUtxo(WALLET.id, TXID, 0);
    const theirs = makeUtxo(OTHER_WALLET.id, OTHER_TXID, 0);

    await seedWallet(WALLET.id, [mine]);
    await seedWallet(OTHER_WALLET.id, [theirs]);
    await record();

    const events = await listEvents();

    expect(events).toHaveLength(1);
    expect(events[0]?.sourceId).toBe(WALLET.id);
    expect(
      (await listUtxos(OTHER_WALLET.id)).map((row) => row.linkedEventId),
    ).toEqual([null]);
  });

  it("C10, C11 — pairs an output with exactly one withdrawal and updates the outflow", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);
    const outflow = makeOutflow();

    await seedWallet(WALLET.id, [output]);
    await upsertEvents([outflow]);
    await record();

    const events = await listEvents();
    const receipt = byId(events, receiptIdFor(output));

    expect(receipt).toMatchObject({
      type: "selfTransferIn",
      sats: VALUE_SATS,
      feeSats: null,
      occurredAt: BLOCK_TIME,
      pairingStatus: "paired",
      pairedEventId: outflow.id,
    });
    expect(byId(events, outflow.id)).toEqual({
      ...outflow,
      pairingStatus: "paired",
      pairedEventId: receipt.id,
      updatedAt: NOW,
    });
    expect(events.filter((event) => event.id === outflow.id)).toHaveLength(1);
  });

  it("C12 — never treats a paired, dismissed or disposed outflow as a candidate, and reopens an unpaired one", async () => {
    const paired = makeOutflow({
      id: "evt_withdrawal_paired",
      occurredAt: BLOCK_TIME,
      sats: VALUE_SATS,
      pairingStatus: "paired",
      pairedEventId: "evt_inbound",
    });
    const dismissed = makeOutflow({
      id: "evt_withdrawal_dismissed",
      occurredAt: BLOCK_TIME - 120_000,
      sats: VALUE_SATS + 30_000,
      pairingStatus: "dismissed",
    });
    const disposed = makeOutflow({
      id: "evt_withdrawal_disposed",
      occurredAt: BLOCK_TIME - 240_000,
      sats: VALUE_SATS + 60_000,
      pairingStatus: "disposed",
    });
    const unpaired = makeOutflow({
      id: "evt_withdrawal_unpaired",
      occurredAt: BLOCK_TIME - 360_000,
      sats: VALUE_SATS + 90_000,
      pairingStatus: "unpaired",
    });

    const outputs = [
      makeUtxo(WALLET.id, TXID, 0),
      makeUtxo(WALLET.id, OTHER_TXID, 1, {
        blockTime: BLOCK_TIME - 120_000,
        valueSats: VALUE_SATS + 30_000,
      }),
      makeUtxo(WALLET.id, "cc".repeat(32), 0, {
        blockTime: BLOCK_TIME - 240_000,
        valueSats: VALUE_SATS + 60_000,
      }),
      makeUtxo(WALLET.id, "dd".repeat(32), 0, {
        blockTime: BLOCK_TIME - 360_000,
        valueSats: VALUE_SATS + 90_000,
      }),
    ];

    await seedWallet(WALLET.id, outputs);
    await upsertEvents([paired, dismissed, disposed, unpaired]);
    await record();

    const events = await listEvents();

    for (const output of outputs.slice(0, 3)) {
      expect(byId(events, receiptIdFor(output))).toMatchObject({
        type: "unknownBasisAcquisition",
      });
    }

    expect(byId(events, paired.id)).toEqual(paired);
    expect(byId(events, dismissed.id)).toEqual(dismissed);
    expect(byId(events, disposed.id)).toEqual(disposed);
    expect(byId(events, unpaired.id)).toEqual({
      ...unpaired,
      pairingStatus: "paired",
      pairedEventId: receiptIdFor(outputs[3] as ChainStateUtxo),
      updatedAt: NOW,
    });
    expect(
      byId(events, receiptIdFor(outputs[3] as ChainStateUtxo)),
    ).toMatchObject({
      type: "selfTransferIn",
      pairingStatus: "paired",
      pairedEventId: unpaired.id,
    });
  });

  it("C6 — does not re-decide a stored estimated receipt into a pair", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);
    const estimated = makeStoredReceipt(output, {
      amountMinor: 1_000,
      basisProvenance: "estimated",
    });
    const outflow = makeOutflow();

    await seedWallet(WALLET.id, [output]);
    await upsertEvents([estimated, outflow]);
    await record();

    const events = await listEvents();

    expect(byId(events, estimated.id)).toEqual(estimated);
    expect(byId(events, outflow.id)).toMatchObject({
      pairingStatus: "pending",
      pairedEventId: null,
    });
  });

  it("C6 — does not count a stored estimated receipt in the amount-matching withhold", async () => {
    const outflow = makeOutflow({ occurredAt: BLOCK_TIME - 86_400_000 - 1 });
    const output = makeUtxo(WALLET.id, TXID, 0, {
      blockTime: BLOCK_TIME - 86_400_000 - 1,
    });
    const estimated = makeStoredReceipt(output, {
      amountMinor: 1_000,
      basisProvenance: "estimated",
    });

    await seedProvenGap(WALLET.id);
    await upsertSources([makeWalletSource()]);
    await upsertEvents([estimated, outflow]);
    await record();

    const events = await listEvents();

    expect(byId(events, estimated.id)).toEqual(estimated);
    expect(byId(events, outflow.id)).toEqual({
      ...outflow,
      pairingStatus: "unpaired",
      updatedAt: NOW,
    });
  });

  it("C13 — writes nothing for an output with two candidates", async () => {
    const first = makeOutflow({
      id: "evt_withdrawal_one",
      occurredAt: BLOCK_TIME - 1_000,
    });
    const second = makeOutflow({
      id: "evt_withdrawal_two",
      occurredAt: BLOCK_TIME + 1_000,
    });

    await seedWallet(WALLET.id, [makeUtxo(WALLET.id, TXID, 0)]);
    await upsertEvents([first, second]);
    await record();

    expect(await listEvents()).toEqual([first, second]);
  });

  it("#200 C3 — marks a pending outflow unpaired once the stored walk proves both gaps", async () => {
    const outflow = makeOutflow({ occurredAt: BLOCK_TIME - 86_400_000 - 1 });

    await seedProvenGap(WALLET.id);
    await upsertSources([makeWalletSource()]);
    await upsertEvents([outflow]);

    expect(await record()).toBe(0);
    expect(byId(await listEvents(), outflow.id)).toEqual({
      ...outflow,
      pairingStatus: "unpaired",
      updatedAt: NOW,
    });
  });

  it("#200 C3 — leaves the outflow pending while either chain is short of its gap", async () => {
    const outflow = makeOutflow({ occurredAt: BLOCK_TIME - 86_400_000 - 1 });

    await seedProvenGap(WALLET.id, [0]);
    await upsertSources([makeWalletSource()]);
    await upsertEvents([outflow]);
    await record();

    expect(byId(await listEvents(), outflow.id)).toEqual(outflow);
  });

  it("#200 C3 — leaves the outflow pending when the wallet has no stored rows", async () => {
    const outflow = makeOutflow({ occurredAt: BLOCK_TIME - 86_400_000 - 1 });

    await upsertSources([makeWalletSource()]);
    await upsertEvents([outflow]);
    await record();

    expect(byId(await listEvents(), outflow.id)).toEqual(outflow);
  });

  it("#200 C3 — leaves the outflow pending when the completion stamp precedes the bound", async () => {
    const outflow = makeOutflow({ occurredAt: BLOCK_TIME - 86_400_000 - 1 });

    await seedProvenGap(WALLET.id);
    await upsertSources([
      makeWalletSource({ lastSyncedAt: BLOCK_TIME - 86_400_000 - 2 }),
    ]);
    await upsertEvents([outflow]);
    await record();

    expect(byId(await listEvents(), outflow.id)).toEqual(outflow);
  });

  it("#200 C12 — applies the pass after the receipt write and counts receipts only", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);
    const outflow = makeOutflow();

    await seedWallet(WALLET.id, [output]);
    await seedProvenGap(WALLET.id);
    await upsertSources([makeWalletSource()]);
    await upsertEvents([outflow]);

    expect(await record()).toBe(1);
    expect(byId(await listEvents(), outflow.id)).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: receiptIdFor(output),
    });
  });

  it("#200 C6 — leaves the outflow pending and writes no unpaired status when no source is stored", async () => {
    const outflow = makeOutflow({
      occurredAt: BLOCK_TIME - 86_400_000 - 1,
    });

    await seedWallet(WALLET.id, [makeUtxo(WALLET.id, TXID, 0)]);
    await upsertEvents([outflow]);

    expect(await listSources()).toEqual([]);

    await record();

    const events = await listEvents();

    expect(byId(events, outflow.id)).toEqual(outflow);
    expect(
      events.some(
        (event) =>
          "pairingStatus" in event && event.pairingStatus === "unpaired",
      ),
    ).toBe(false);
  });

  it("C15 — folds the written pair into one movement and stops offering the withdrawal", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);
    const outflow = makeOutflow();

    await seedWallet(WALLET.id, [output]);
    await upsertEvents([outflow]);
    await record();

    const events = [...(await listEvents())];
    const movements = buildLedgerMovements(events);

    expect(movements).toHaveLength(1);
    expect(movements[0]?.key).toBe(outflow.id);
    expect(movements[0]?.counterpart?.id).toBe(receiptIdFor(output));
    expect(movements[0]?.pairingStatus).toBe("paired");
    expect(isTransferWithoutRecordedCounterpart(byId(events, outflow.id))).toBe(
      false,
    );
  });

  it("C16 — replaces a producer receipt in place once its withdrawal arrives", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);
    const stored = makeStoredReceipt(output);
    const outflow = makeOutflow();

    await seedWallet(WALLET.id, [output]);
    await upsertEvents([stored, outflow]);
    await record();

    const events = await listEvents();
    const replaced = byId(events, stored.id);

    expect(replaced).toEqual({
      id: stored.id,
      type: "selfTransferIn",
      occurredAt: stored.occurredAt,
      updatedAt: NOW,
      settlementCurrency: stored.settlementCurrency,
      sats: stored.sats,
      feeSats: stored.feeSats,
      description: stored.description,
      note: stored.note,
      sourceId: stored.sourceId,
      sourceLabel: stored.sourceLabel,
      counterparty: stored.counterparty,
      externalId: stored.externalId,
      txid: stored.txid,
      pairingStatus: "paired",
      pairedEventId: outflow.id,
    });
    expect(replaced).not.toHaveProperty("amountMinor");
    expect(replaced).not.toHaveProperty("basisProvenance");
    expect(replaced).not.toHaveProperty("classification");
    expect(byId(events, outflow.id)).toEqual({
      ...outflow,
      pairingStatus: "paired",
      pairedEventId: stored.id,
      updatedAt: NOW,
    });
  });

  for (const spoken of [
    { amountMinor: 5_000 },
    { basisProvenance: "user" as const },
    { classification: "mining" as const },
  ]) {
    it(`C17 — refuses the replacement once the user has spoken (${Object.keys(spoken)[0]})`, async () => {
      const output = makeUtxo(WALLET.id, TXID, 0);
      const stored = makeStoredReceipt(output, spoken);

      await seedWallet(WALLET.id, [output]);
      await upsertEvents([stored]);
      await record();

      expect(byId(await listEvents(), stored.id)).toEqual(stored);
    });
  }

  it("C17 — carries a note and a counterparty through the replacement", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);
    const stored = makeStoredReceipt(output, {
      note: "moved from the exchange",
      counterparty: "Alice",
    });

    await seedWallet(WALLET.id, [output]);
    await upsertEvents([stored, makeOutflow()]);
    await record();

    expect(byId(await listEvents(), stored.id)).toMatchObject({
      type: "selfTransferIn",
      note: "moved from the exchange",
      counterparty: "Alice",
    });
  });

  it("C18 — keeps a classified receipt and its basis across a later pass", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);

    await seedWallet(WALLET.id, [output]);
    await record();
    await classifyStoredLedgerEvent(receiptIdFor(output), "mining", 12_345);
    await upsertEvents([makeOutflow()]);
    await record();

    expect(byId(await listEvents(), receiptIdFor(output))).toMatchObject({
      type: "acquisition",
      classification: "mining",
      amountMinor: 12_345,
      basisProvenance: "user",
    });
  });

  it("C19 — a second pass over the same wallet writes nothing and opens no transaction", async () => {
    await seedWallet(WALLET.id, [makeUtxo(WALLET.id, TXID, 0)]);

    const transaction = vi.spyOn(db, "transaction");

    await record();

    expect(transaction).toHaveBeenCalledTimes(1);

    const events = await listEvents();
    const rows = await listUtxos(WALLET.id);

    await record();

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(await listEvents()).toEqual(events);
    expect(await listUtxos(WALLET.id)).toEqual(rows);
  });

  it("C20 — a second wallet over the same descriptor writes no second event", async () => {
    await seedWallet(WALLET.id, [makeUtxo(WALLET.id, TXID, 0)]);
    await record();

    const first = await listEvents();

    await seedWallet(OTHER_WALLET.id, [makeUtxo(OTHER_WALLET.id, TXID, 0)]);
    await record({
      sourceId: OTHER_WALLET.id,
      sourceLabel: OTHER_WALLET.label,
    });

    expect(await listEvents()).toEqual(first);
    expect(first[0]).toMatchObject({
      sourceId: WALLET.id,
      sourceLabel: WALLET.label,
    });
  });

  it("C22 — records the link on the row and keeps it when a re-observation carries none", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);

    await seedWallet(WALLET.id, [output]);
    await record();

    const [linked] = await listUtxos(WALLET.id);

    expect(linked?.linkedEventId).toBe(receiptIdFor(output));

    if (linked === undefined) {
      throw new Error("the utxo row was not stored");
    }

    await recordUtxos([{ ...linked, linkedEventId: null }]);

    expect((await listUtxos(WALLET.id))[0]?.linkedEventId).toBe(
      receiptIdFor(output),
    );
  });

  it("C32 — never writes a decision for a row that is gone or belongs to another wallet", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);
    const get = vi.spyOn(db.utxos, "get");

    await seedWallet(WALLET.id, [output]);

    get.mockResolvedValueOnce(undefined);
    await record();

    expect(await listEvents()).toEqual([]);

    get.mockResolvedValueOnce({ ...output, walletId: OTHER_WALLET.id });
    await record();

    expect(await listEvents()).toEqual([]);
  });

  it("C23 — lands the receipt and its link together or not at all", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);

    await seedWallet(WALLET.id, [output]);

    vi.spyOn(db.events, "put").mockRejectedValueOnce(
      new Error("the receipt could not be written"),
    );

    await expect(record()).rejects.toThrow();

    expect(await listEvents()).toEqual([]);
    expect((await listUtxos(WALLET.id))[0]?.linkedEventId).toBeNull();

    vi.spyOn(db.utxos, "update").mockRejectedValueOnce(
      new Error("the link could not be written"),
    );

    await expect(record()).rejects.toThrow();

    expect(await listEvents()).toEqual([]);
    expect((await listUtxos(WALLET.id))[0]?.linkedEventId).toBeNull();
  });

  it("C26 — paginates a receipt like any statement event", async () => {
    const receiptTime = 1_700_000_012_500;
    const statementEvents = Array.from({ length: 25 }, (_, index) =>
      makeAcquisition(
        `evt_statement_${String(index).padStart(2, "0")}`,
        1_700_000_000_000 + index * 1_000,
      ),
    );
    const output = makeUtxo(WALLET.id, TXID, 0, { blockTime: receiptTime });

    await upsertEvents(statementEvents);
    await seedWallet(WALLET.id, [output]);
    await record();

    const expected = (await listEvents())
      .slice()
      .sort(
        (left, right) =>
          left.occurredAt - right.occurredAt ||
          (left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
      )
      .map((event) => event.id);

    const walk = async (): Promise<string[]> => {
      const collected: string[] = [];

      for (let page = 1; page <= expected.length; page += 1) {
        const result = await queryEventPage({
          order: "asc",
          page,
          pageSize: 5,
        });
        collected.push(...result.data.map((event) => event.id));

        if (result.data.length === 0) {
          break;
        }
      }

      return collected;
    };

    expect(await walk()).toEqual(expected);

    const secondPage = await queryEventPage({
      order: "asc",
      page: 2,
      pageSize: 10,
    });

    expect(secondPage.data.map((event) => event.id)).toContain(
      receiptIdFor(output),
    );
  });

  it("C28 — an outflow claimed by the earlier output never pairs a second time", async () => {
    const earlier = makeUtxo(WALLET.id, TXID, 0, {
      blockTime: BLOCK_TIME - 1_000,
    });
    const later = makeUtxo(WALLET.id, OTHER_TXID, 1, {
      blockTime: BLOCK_TIME + 1_000,
    });
    const outflow = makeOutflow();

    await seedWallet(WALLET.id, [later, earlier]);
    await upsertEvents([outflow]);
    await record();

    const events = await listEvents();

    expect(byId(events, receiptIdFor(earlier))).toMatchObject({
      type: "selfTransferIn",
      pairedEventId: outflow.id,
    });
    expect(byId(events, receiptIdFor(later))).toMatchObject({
      type: "unknownBasisAcquisition",
      sourceId: WALLET.id,
    });
    expect(byId(events, outflow.id)).toMatchObject({
      pairingStatus: "paired",
      pairedEventId: receiptIdFor(earlier),
    });
  });

  it("C29 — pairs at the window and tolerance boundaries and not one millisecond or satoshi beyond", async () => {
    const cases = [
      {
        id: "within-window",
        offset: 86_400_000,
        sats: VALUE_SATS - 10_000,
        pairs: true,
      },
      {
        id: "beyond-window",
        offset: 86_400_000 + 1,
        sats: VALUE_SATS,
        pairs: false,
      },
      {
        id: "within-tolerance",
        offset: 0,
        sats: VALUE_SATS - 10_000,
        pairs: true,
      },
      {
        id: "beyond-tolerance",
        offset: 0,
        sats: VALUE_SATS - 10_000 - 1,
        pairs: false,
      },
    ];

    for (const testCase of cases) {
      await clear();
      await clearChainState();

      const output = makeUtxo(WALLET.id, TXID, 0);
      const outflow = makeOutflow({
        id: `evt_withdrawal_${testCase.id}`,
        occurredAt: BLOCK_TIME - testCase.offset,
        sats: testCase.sats,
      });

      await seedWallet(WALLET.id, [output]);
      await upsertEvents([outflow]);
      await record();

      expect(
        byId(await listEvents(), receiptIdFor(output)).type,
        `the ${testCase.id} case`,
      ).toBe(testCase.pairs ? "selfTransferIn" : "unknownBasisAcquisition");
    }
  });

  it("C24 — derives an estimate for a stored receipt and persists nothing", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);
    const stored = makeStoredReceipt(output, { settlementCurrency: "USD" });

    await seedWallet(WALLET.id, [output]);
    await upsertEvents([stored]);

    const events = await listEvents();
    const eventsBefore = structuredClone(events);
    const rows = structuredClone(await listUtxos(WALLET.id));
    const groups = await listGroups();
    const lots = computeLots(events, FIFO_LOT_STRATEGY, groups);
    const lotsBefore = structuredClone(lots);
    const resolved = resolveEstimatedBasis(lots, prices);

    const snapshot = derivePortfolioSnapshot(
      {
        events,
        prices,
        groups,
        sources: await listSources(),
        chainState: [],
        unlinkedOutputs: [],
      },
      Date.now(),
    );

    expect(snapshot.coverage).toEqual({
      knownSats: 0,
      estimatedSats: VALUE_SATS,
      unknownSats: 0,
      knownBasisMinor: 0,
      estimatedBasisMinor: 7_200,
    });
    expect(resolved.lots).toEqual([
      {
        acquisitionEventId: stored.id,
        acquiredAt: BLOCK_TIME,
        satsRemaining: VALUE_SATS,
        basis: { kind: "estimated", basisMinor: 7_200 },
        recordedBasisMinor: null,
        recordedCurrency: null,
      },
    ]);
    expect(await listEvents()).toEqual(eventsBefore);
    expect(await listUtxos(WALLET.id)).toEqual(rows);
    expect(events).toEqual(eventsBefore);
    expect(lots).toEqual(lotsBefore);
  });

  it("C25 — still re-decides the receipt once the portfolio was derived", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);
    const stored = makeStoredReceipt(output, { settlementCurrency: "USD" });
    const outflow = makeOutflow();

    await seedWallet(WALLET.id, [output]);
    await upsertEvents([stored]);

    const events = await listEvents();
    const derived = derivePortfolioSnapshot(
      {
        events,
        prices,
        groups: await listGroups(),
        sources: await listSources(),
        chainState: [],
        unlinkedOutputs: [],
      },
      Date.now(),
    );

    expect(derived.coverage.estimatedSats).toBe(VALUE_SATS);

    await upsertEvents([outflow]);
    await record();

    const repaired = await listEvents();
    const replaced = byId(repaired, stored.id);

    expect(replaced).toEqual({
      id: stored.id,
      type: "selfTransferIn",
      occurredAt: stored.occurredAt,
      updatedAt: NOW,
      settlementCurrency: stored.settlementCurrency,
      sats: VALUE_SATS,
      feeSats: stored.feeSats,
      description: stored.description,
      note: stored.note,
      sourceId: WALLET.id,
      sourceLabel: WALLET.label,
      counterparty: stored.counterparty,
      externalId: stored.externalId,
      txid: stored.txid,
      pairingStatus: "paired",
      pairedEventId: outflow.id,
    });
    expect(replaced).not.toHaveProperty("amountMinor");
    expect(replaced).not.toHaveProperty("basisProvenance");
    expect(replaced).not.toHaveProperty("classification");
    expect(byId(repaired, outflow.id)).toEqual({
      ...outflow,
      pairingStatus: "paired",
      pairedEventId: stored.id,
      updatedAt: NOW,
    });

    const after = resolveEstimatedBasis(
      computeLots(repaired, FIFO_LOT_STRATEGY, []),
      prices,
    );

    expect(
      after.lots.filter((lot) => lot.acquisitionEventId === stored.id),
    ).toEqual([]);
    expect(after.coverage.estimatedSats).toBe(0);
  });
});

describe("a deleted receipt and the wallet pass", () => {
  it("C6 — writes no receipt whose id a tombstone holds when the wallet pass runs again", async () => {
    const output = makeUtxo(WALLET.id, TXID, 0);
    const receiptId = makeLedgerEventId("wallet", `${TXID}:0`);

    await seedWallet(WALLET.id, [output]);
    await record();
    expect(await deleteStoredLedgerEvent(receiptId)).toMatchObject({
      id: receiptId,
    });

    expect(await record()).toBe(0);

    expect((await listEvents()).some((event) => event.id === receiptId)).toBe(
      false,
    );
    expect(await listDeletedEvents()).toEqual([
      {
        id: receiptId,
        deletedAt: expect.any(Number),
        occurredAt: 1_700_000_000_000,
        type: "unknownBasisAcquisition",
        sats: 120_000,
        sourceLabel: "Ledger cold",
        description: null,
      },
    ]);
  });
});

describe("a transfer from an added non-native account to a native segwit account", () => {
  type AccountSeed = {
    id: string;
    label: string;
    descriptor: string;
    accountType: "legacy" | "nestedSegwit" | "nativeSegwit" | "taproot";
    confirmedPrefix: boolean;
    expectedPrefix: "xpub" | "ypub" | "zpub";
    expectedScriptType: "p2pkh" | "p2sh-p2wpkh" | "p2wpkh" | "p2tr";
    expectedAddressPrefix: "1" | "3" | "bc1" | "bc1p";
  };

  const addAccount = async (account: AccountSeed): Promise<void> => {
    const validation = validateDescriptor(account.descriptor, {
      accountType: account.accountType,
      confirmedPrefix: account.confirmedPrefix,
    });

    expect(validation).toEqual({
      valid: true,
      prefix: account.expectedPrefix,
      accountType: account.accountType,
      scriptType: account.expectedScriptType,
    });

    const walk = deriveWalletChains({
      descriptor: account.descriptor,
      accountType: account.accountType,
    });

    expect(
      walk.external.addresses[0]?.address.startsWith(
        account.expectedAddressPrefix,
      ),
    ).toBe(true);

    const source: Source = makeDemoSource({
      id: account.id,
      kind: "wallet",
      label: account.label,
      lastSyncedAt: NOW,
    });

    await saveWalletSource({
      source,
      descriptor: account.descriptor,
      scriptType: account.expectedScriptType,
    });
  };

  const expectKnownBasisCarriedToNative = async (
    sourceAccount: AccountSeed,
  ): Promise<void> => {
    const nativeAccount: AccountSeed = {
      id: "src_added_native",
      label: "Native wallet",
      descriptor: DEMO_WALLET_DESCRIPTOR,
      accountType: "nativeSegwit",
      confirmedPrefix: false,
      expectedPrefix: "zpub",
      expectedScriptType: "p2wpkh",
      expectedAddressPrefix: "bc1",
    };

    await addAccount(sourceAccount);
    await addAccount(nativeAccount);

    const walletSources = await listWalletDescriptors();

    expect(walletSources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceId: sourceAccount.id,
          descriptor: sourceAccount.descriptor,
          scriptType: sourceAccount.expectedScriptType,
        }),
        expect.objectContaining({
          sourceId: nativeAccount.id,
          descriptor: nativeAccount.descriptor,
          scriptType: nativeAccount.expectedScriptType,
        }),
      ]),
    );

    const fundingTxid = "f1".repeat(32);
    const spendTxid = "f2".repeat(32);
    const spentBlockTime = BLOCK_TIME + 60_000;
    const funding = makeUtxo(sourceAccount.id, fundingTxid, 0, {
      blockHeight: 800_000,
      blockTime: BLOCK_TIME,
      spentByTxid: spendTxid,
      spentBlockHeight: 800_010,
      spentBlockTime,
      spentFeeSats: 0,
    });
    const received = makeUtxo(nativeAccount.id, spendTxid, 0, {
      valueSats: funding.valueSats,
      blockHeight: 800_010,
      blockTime: spentBlockTime,
    });

    await seedWallet(sourceAccount.id, [funding]);
    await seedWallet(nativeAccount.id, [received]);

    const acquisition: AcquisitionEvent = {
      id: receiptIdFor(funding),
      type: "acquisition",
      occurredAt: BLOCK_TIME,
      updatedAt: OLD_NOW,
      settlementCurrency: "USD",
      sats: funding.valueSats,
      feeSats: null,
      description: null,
      note: null,
      sourceId: sourceAccount.id,
      sourceLabel: sourceAccount.label,
      counterparty: null,
      externalId: `${funding.txid}:0`,
      txid: funding.txid,
      amountMinor: 5_000,
      basisProvenance: "recorded",
      classification: null,
    };

    await upsertEvents([acquisition]);
    await recordWalletReceipts({
      sourceId: sourceAccount.id,
      sourceLabel: sourceAccount.label,
      settlementCurrency: "USD",
      now: NOW,
      walletSources,
    });
    await recordWalletReceipts({
      sourceId: nativeAccount.id,
      sourceLabel: nativeAccount.label,
      settlementCurrency: "USD",
      now: NOW,
      walletSources,
    });

    const events = await listEvents();
    const outflow = events.find((event) => event.type === "selfTransferOut");
    const inflow = events.find((event) => event.type === "selfTransferIn");

    if (
      outflow?.type !== "selfTransferOut" ||
      inflow?.type !== "selfTransferIn"
    ) {
      throw new Error("the wallet pass should write both transfer sides");
    }

    expect(outflow).toMatchObject({
      sourceId: sourceAccount.id,
      sourceLabel: sourceAccount.label,
      txid: spendTxid,
      pairingStatus: "paired",
      pairedEventId: inflow.id,
    });
    expect(inflow).toMatchObject({
      sourceId: nativeAccount.id,
      sourceLabel: nativeAccount.label,
      txid: spendTxid,
      pairingStatus: "paired",
      pairedEventId: outflow.id,
    });

    const result = computeLots(events, FIFO_LOT_STRATEGY, []);

    expect(result.lots).toEqual([
      expect.objectContaining({
        sourceId: nativeAccount.id,
        sourceLabel: nativeAccount.label,
        sats: funding.valueSats,
        satsRemaining: funding.valueSats,
        basisMinor: 5_000,
      }),
    ]);
    expect(result.unknownBasisSats).toBe(0);
  };

  it("pairs a legacy-to-native self-transfer from added accounts and carries the known basis", async () => {
    await expectKnownBasisCarriedToNative({
      id: "src_added_legacy",
      label: "Old wallet",
      descriptor: DEMO_BIP44_XPUB_DESCRIPTOR,
      accountType: "legacy",
      confirmedPrefix: true,
      expectedPrefix: "xpub",
      expectedScriptType: "p2pkh",
      expectedAddressPrefix: "1",
    });
  });

  it("pairs a nested-to-native self-transfer from added accounts and carries the known basis", async () => {
    await expectKnownBasisCarriedToNative({
      id: "src_added_nested",
      label: "Nested wallet",
      descriptor: DEMO_BIP49_YPUB_DESCRIPTOR,
      accountType: "nestedSegwit",
      confirmedPrefix: false,
      expectedPrefix: "ypub",
      expectedScriptType: "p2sh-p2wpkh",
      expectedAddressPrefix: "3",
    });
  });

  it("pairs a taproot-to-native self-transfer from added accounts and carries the known basis", async () => {
    await expectKnownBasisCarriedToNative({
      id: "src_added_taproot",
      label: "Taproot wallet",
      descriptor: DEMO_BIP86_XPUB_DESCRIPTOR,
      accountType: "taproot",
      confirmedPrefix: true,
      expectedPrefix: "xpub",
      expectedScriptType: "p2tr",
      expectedAddressPrefix: "bc1p",
    });
  });
});
