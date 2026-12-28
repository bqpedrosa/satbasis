import {
  type Address,
  type ChainStateUtxo,
  makeAddressId,
  makeUtxoId,
} from "@satbasis/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredStrikeKey } from "@/lib/db/client";
import {
  makeAcquisitionEvent,
  makeDeposit,
  makeLedgerEvents,
  makeSource,
} from "../../test/backup-fixtures";
import { makeReconciliationRecord } from "../../test/reconciliation-fixtures";
import { db } from "./client";
import { recordAddresses, recordCoverage, recordUtxos } from "./index";
import { replaceStores } from "./replace";

const makeAddress = (walletId = "src_wallet"): Address => ({
  id: makeAddressId({ walletId, chain: 0, index: 0 }),
  walletId,
  chain: 0,
  index: 0,
  address: `bc1q${walletId}`,
  derivationPath: "m/84'/0'/0'/0/0",
  used: true,
});

const makeUtxo = (
  walletId = "src_wallet",
  overrides: Partial<ChainStateUtxo> = {},
): ChainStateUtxo => ({
  id: makeUtxoId({ walletId, txid: "tx_chain", vout: 0 }),
  walletId,
  addressId: makeAddressId({ walletId, chain: 0, index: 0 }),
  txid: "tx_chain",
  vout: 0,
  valueSats: 50_000,
  blockHeight: 800_000,
  blockTime: 1_700_000_000_000,
  linkedEventId: null,
  spentByTxid: null,
  spentBlockHeight: null,
  spentBlockTime: null,
  spentFeeSats: null,
  ...overrides,
});

const clearAll = async (): Promise<void> => {
  await db.events.clear();
  await db.deposits.clear();
  await db.sources.clear();
  await db["strike-keys"].clear();
  await db.addresses.clear();
  await db.utxos.clear();
  await db["transfer-groups"].clear();
  await db["deleted-events"].clear();
  await db.statements.clear();
  await db.prices.clear();
  await db.coverage.clear();
  await db.reconciliations.clear();
};

const snapshot = async () => ({
  events: await db.events.toArray(),
  deposits: await db.deposits.toArray(),
  sources: await db.sources.toArray(),
  strikeKeys: await db["strike-keys"].toArray(),
  addresses: await db.addresses.toArray(),
  utxos: await db.utxos.toArray(),
  groups: await db["transfer-groups"].toArray(),
  deletedEvents: await db["deleted-events"].toArray(),
  statements: await db.statements.toArray(),
  reconciliations: await db.reconciliations.toArray(),
});

beforeEach(clearAll);

describe("replaceStores", () => {
  it("replaces every store with the payload it is given", async () => {
    const restoredEvent = makeAcquisitionEvent({ id: "evt_restored" });

    await db.events.bulkPut(makeLedgerEvents());
    await db.deposits.put(makeDeposit());
    await db.sources.bulkPut([
      makeSource(),
      makeSource({ id: "src_stale", label: "Stale" }),
    ]);
    await db["strike-keys"].put({ sourceId: "src_stale", key: "stale-key" });

    await replaceStores({
      events: [restoredEvent],
      deposits: [makeDeposit({ transactionId: "txn_restored" })],
      sources: [{ ...makeSource({ id: "src_restored" }), descriptor: "zpub" }],
      strikeKeys: [{ sourceId: "src_restored", key: "restored-key" }],
      groups: [],
      deletedEvents: [],
      statements: [],
    });

    expect(await db.events.count()).toBe(1);
    expect(await db.events.toArray()).toEqual([restoredEvent]);
    expect(await db.deposits.toArray()).toEqual([
      makeDeposit({ transactionId: "txn_restored" }),
    ]);
    expect(await db.sources.toArray()).toEqual([
      { ...makeSource({ id: "src_restored" }), descriptor: "zpub" },
    ]);
    expect(await db["strike-keys"].toArray()).toEqual([
      { sourceId: "src_restored", key: "restored-key" },
    ]);
  });

  it("empties a store the payload leaves empty", async () => {
    await db.events.bulkPut(makeLedgerEvents());
    await db.sources.bulkPut([makeSource()]);

    await replaceStores({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
      groups: [],
      deletedEvents: [],
      statements: [],
    });

    expect(await snapshot()).toEqual({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
      addresses: [],
      utxos: [],
      groups: [],
      deletedEvents: [],
      statements: [],
      reconciliations: [],
    });
  });

  it("clears the chain state a restored file does not carry", async () => {
    const retiredWallet = "src_retired";

    await recordAddresses([makeAddress(retiredWallet)]);
    await recordUtxos([
      makeUtxo(retiredWallet, { linkedEventId: "evt_not_in_the_file" }),
    ]);
    expect(await db.addresses.count()).toBe(1);
    expect(await db.utxos.count()).toBe(1);

    await replaceStores({
      events: [makeAcquisitionEvent({ id: "evt_restored" })],
      deposits: [],
      sources: [makeSource({ id: "src_restored" })],
      strikeKeys: [],
      groups: [],
      deletedEvents: [],
      statements: [],
    });

    await recordCoverage([
      {
        id: `${retiredWallet}:0`,
        walletId: retiredWallet,
        chain: 0,
        coveredAt: 100,
      },
    ]);
    expect(await db.coverage.count()).toBe(1);

    await replaceStores({
      events: [makeAcquisitionEvent({ id: "evt_restored" })],
      deposits: [],
      sources: [makeSource({ id: "src_restored" })],
      strikeKeys: [],
      groups: [],
      deletedEvents: [],
      statements: [],
    });

    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
    expect(await db.coverage.toArray()).toEqual([]);
    expect(await db.events.count()).toBe(1);
    expect(await db.sources.count()).toBe(1);
  });

  it("rolls every store back when a write fails part-way through", async () => {
    await db.events.bulkPut(makeLedgerEvents());
    await db.deposits.put(makeDeposit());
    await db.sources.bulkPut([makeSource()]);
    await db["strike-keys"].put({ sourceId: "src_wallet", key: "stored-key" });
    await recordAddresses([makeAddress()]);
    await recordUtxos([makeUtxo()]);
    const before = await snapshot();

    await expect(
      replaceStores({
        events: [makeAcquisitionEvent({ id: "evt_restored" })],
        deposits: [],
        sources: [makeSource({ id: "src_restored" })],
        strikeKeys: [
          {
            sourceId: undefined,
            key: "no-source",
          } as unknown as StoredStrikeKey,
        ],
        groups: [],
        deletedEvents: [],
        statements: [],
      }),
    ).rejects.toThrow();

    expect(await snapshot()).toEqual(before);
  });

  it("C16 — leaves the price cache in place when a restore replaces the stores", async () => {
    const row = {
      currency: "USD" as const,
      points: [{ timestamp: 1_700_000_000_000, price: 90_000 }],
      fetchedAt: 1_700_000_000_000,
      spotTimestamp: 1_700_000_000_000,
    };
    await db.prices.put(row);

    await replaceStores({
      events: [makeAcquisitionEvent({ id: "evt_restored" })],
      deposits: [],
      sources: [],
      strikeKeys: [],
      groups: [],
      deletedEvents: [],
      statements: [],
    });

    expect(await db.prices.get("USD")).toEqual(row);
  });

  it("clears the reconciliation record a restored file does not carry", async () => {
    await db.reconciliations.put(makeReconciliationRecord());

    await replaceStores({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
      groups: [],
      deletedEvents: [],
      statements: [],
    });

    expect(await db.reconciliations.count()).toBe(0);
  });

  it("C19 — opens one read-write transaction over every store a restore replaces", async () => {
    const transaction = vi.spyOn(db, "transaction");

    await replaceStores({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
      groups: [],
      deletedEvents: [],
      statements: [],
    });

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledWith(
      "rw",
      [
        db.events,
        db.deposits,
        db.sources,
        db["strike-keys"],
        db.addresses,
        db.utxos,
        db.coverage,
        db["transfer-groups"],
        db["deleted-events"],
        db.statements,
        db.reconciliations,
      ],
      expect.any(Function),
    );

    transaction.mockRestore();
  });

  it("declares no schema version of its own", () => {
    expect(db.verno).toBe(13);
    expect(db.tables.map((table) => table.name).sort()).toEqual([
      "addresses",
      "coverage",
      "deleted-events",
      "deposits",
      "events",
      "fx-series",
      "prices",
      "reconciliations",
      "sources",
      "statements",
      "strike-keys",
      "transfer-groups",
      "utxos",
    ]);
  });
});
