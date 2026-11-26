import "fake-indexeddb/auto";
import {
  type AcquisitionEvent,
  LEDGER_EVENT_ID_NAMESPACE,
  makeLedgerEventId,
  type Source,
  type StrikeCsvDeposit,
} from "@zk-sats/core";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import {
  ADDRESSES_STORE,
  DATABASE_NAME,
  DELETED_EVENTS_STORE,
  DEPOSITS_STORE,
  db,
  EVENTS_STORE,
  PRICES_STORE,
  SOURCES_STORE,
  STATEMENTS_STORE,
  STRIKE_KEYS_STORE,
  TRANSFER_GROUPS_STORE,
  UTXOS_STORE,
} from "./client";

const makeAcquisition = (id: string): AcquisitionEvent => ({
  id,
  type: "acquisition",
  occurredAt: 100,
  updatedAt: 100,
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

const makeDeposit = (transactionId: string): StrikeCsvDeposit => ({
  transactionId,
  occurredAt: 100,
  settlementCurrency: "USD",
  amountMinor: 1_000,
});

const makeSource = (id: string): Source => ({
  id,
  createdAt: 100,
  updatedAt: 100,
  kind: "strike",
  label: "Strike",
  status: "active",
  lastSyncedAt: 100,
  lastError: null,
});

const STORE_LADDER: readonly Record<string, string>[] = [
  { events: EVENTS_STORE, deposits: DEPOSITS_STORE },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
    "deleted-events": DELETED_EVENTS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
    "deleted-events": DELETED_EVENTS_STORE,
    statements: STATEMENTS_STORE,
  },
  {
    events: EVENTS_STORE,
    deposits: DEPOSITS_STORE,
    sources: SOURCES_STORE,
    "strike-keys": STRIKE_KEYS_STORE,
    addresses: ADDRESSES_STORE,
    utxos: UTXOS_STORE,
    "transfer-groups": TRANSFER_GROUPS_STORE,
    "deleted-events": DELETED_EVENTS_STORE,
    statements: STATEMENTS_STORE,
    prices: PRICES_STORE,
  },
];

const openAtVersion = async (throughVersion: number): Promise<Dexie> => {
  const database = new Dexie(DATABASE_NAME);

  for (let version = 1; version <= throughVersion; version += 1) {
    database.version(version).stores(STORE_LADDER[version - 1]);
  }

  await database.open();

  return database;
};

describe("ledger database schema", () => {
  it("declares version 9 with the events, deposits, sources, strike-keys, addresses, utxos, transfer-groups, deleted-events, statements and prices stores", () => {
    expect(db.verno).toBe(9);
    expect(db.events.schema.primKey.name).toBe("id");
    expect(db.deposits.schema.primKey.name).toBe("transactionId");
    expect(db.sources.schema.primKey.name).toBe("id");
    expect(db["strike-keys"].schema.primKey.name).toBe(STRIKE_KEYS_STORE);
    expect(db.addresses.schema.primKey.name).toBe("id");
    expect(db.utxos.schema.primKey.name).toBe("id");
    expect(db["transfer-groups"].schema.primKey.name).toBe(
      TRANSFER_GROUPS_STORE,
    );
    expect(db["deleted-events"].schema.primKey.name).toBe(DELETED_EVENTS_STORE);
    expect(db.statements.schema.primKey.keyPath).toEqual([
      "sourceId",
      "fileName",
    ]);
    expect(db.prices.schema.primKey.name).toBe(PRICES_STORE);
  });

  it("indexes events by occurredAt then id, by type then occurredAt then id, and by txid", () => {
    const indexes = db.events.schema.indexes.map((index) => index.name).sort();

    expect(indexes).toEqual(
      ["[occurredAt+id]", "[type+occurredAt+id]", "txid"].sort(),
    );
  });

  it("indexes addresses by walletId and address", () => {
    const indexes = db.addresses.schema.indexes
      .map((index) => index.name)
      .sort();

    expect(indexes).toEqual(["address", "walletId"].sort());
  });

  it("indexes utxos by walletId, addressId and linkedEventId", () => {
    const indexes = db.utxos.schema.indexes.map((index) => index.name).sort();

    expect(indexes).toEqual(["addressId", "linkedEventId", "walletId"].sort());
  });

  it("repeats every store version 8 declared beside the new one", () => {
    const declared = db.tables.map((table) => table.name).sort();

    expect(declared).toEqual([
      "addresses",
      "deleted-events",
      "deposits",
      "events",
      "prices",
      "sources",
      "statements",
      "strike-keys",
      "transfer-groups",
      "utxos",
    ]);
    expect(db.table("events").schema.primKey.name).toBe("id");
    expect(db.table("deposits").schema.primKey.name).toBe("transactionId");
    expect(db.table("sources").schema.primKey.name).toBe("id");
    expect(db.table("strike-keys").schema.primKey.name).toBe("sourceId");
  });

  it("declares the new stores with the strings the contract keys them by", () => {
    expect(ADDRESSES_STORE).toBe("id, walletId, address");
    expect(UTXOS_STORE).toBe("id, walletId, addressId, linkedEventId");
    expect(TRANSFER_GROUPS_STORE).toBe("id");
    expect(DELETED_EVENTS_STORE).toBe("id");
    expect(STATEMENTS_STORE).toBe("[sourceId+fileName]");
    expect(PRICES_STORE).toBe("currency");
  });

  it("keeps the database name that holds the stored ledger", () => {
    expect(DATABASE_NAME).toBe("zk-sats");
  });

  it("upgrades a version-1 database without losing events or deposits", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionOne = await openAtVersion(1);

    const event = makeAcquisition("evt_version_one");
    const deposit = makeDeposit("txn_version_one");

    await versionOne.table("events").put(event);
    await versionOne.table("deposits").put(deposit);
    versionOne.close();

    await db.open();

    expect(db.verno).toBe(9);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.toArray()).toEqual([]);
    expect(await db["strike-keys"].toArray()).toEqual([]);
    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
    expect(await db["transfer-groups"].toArray()).toEqual([]);
  });

  it("upgrades a version-3 database that was upgraded from version 1, keeping every store", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionOne = await openAtVersion(1);
    versionOne.close();

    const versionThree = await openAtVersion(3);

    expect(versionThree.verno).toBe(3);

    const event = makeAcquisition("evt_upgraded_three");
    const deposit = makeDeposit("txn_upgraded_three");
    const source = makeSource("src_upgraded_three");
    const strikeKey = { sourceId: "src_upgraded_three", key: "v3-brand-key" };

    await versionThree.table("events").put(event);
    await versionThree.table("deposits").put(deposit);
    await versionThree.table("sources").put(source);
    await versionThree.table("strike-keys").put(strikeKey);
    versionThree.close();

    await db.open();

    expect(db.verno).toBe(9);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].get(strikeKey.sourceId)).toEqual(strikeKey);
    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
    expect(await db["transfer-groups"].toArray()).toEqual([]);
  });

  it("upgrades a version-2 database without losing events, deposits or sources", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionTwo = await openAtVersion(2);

    const event = makeAcquisition("evt_version_two");
    const deposit = makeDeposit("txn_version_two");
    const source = makeSource("src_version_two");

    await versionTwo.table("events").put(event);
    await versionTwo.table("deposits").put(deposit);
    await versionTwo.table("sources").put(source);
    versionTwo.close();

    await db.open();

    expect(db.verno).toBe(9);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].toArray()).toEqual([]);
    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
    expect(await db["transfer-groups"].toArray()).toEqual([]);
  });

  it("upgrades a version-3 database without losing a row of any of its four stores", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionThree = await openAtVersion(3);

    const event = makeAcquisition("evt_version_three");
    const deposit = makeDeposit("txn_version_three");
    const source = makeSource("src_version_three");
    const strikeKey = { sourceId: "src_version_three", key: "v3-exchange-key" };

    await versionThree.table("events").put(event);
    await versionThree.table("deposits").put(deposit);
    await versionThree.table("sources").put(source);
    await versionThree.table("strike-keys").put(strikeKey);
    versionThree.close();

    await db.open();

    expect(db.verno).toBe(9);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].get(strikeKey.sourceId)).toEqual(strikeKey);
    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
    expect(await db["transfer-groups"].toArray()).toEqual([]);
  });

  it("upgrades a version-4 database without losing a row of any of its six stores", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionFour = await openAtVersion(4);

    const event = makeAcquisition("evt_version_four");
    const deposit = makeDeposit("txn_version_four");
    const source = makeSource("src_version_four");
    const strikeKey = { sourceId: "src_version_four", key: "v4-exchange-key" };
    const address = {
      id: "addr_version_four",
      walletId: "src_version_four",
      chain: 0 as const,
      index: 0,
      address: "bc1qversionfour",
      derivationPath: "m/84'/0'/0'/0/0",
      used: false,
    };
    const utxo = {
      id: "utxo_version_four",
      walletId: "src_version_four",
      addressId: "addr_version_four",
      txid: "tx_version_four",
      vout: 0,
      valueSats: 1_000,
      blockHeight: null,
      blockTime: null,
      linkedEventId: null,
      spentByTxid: null,
      spentBlockHeight: null,
      spentBlockTime: null,
      spentFeeSats: null,
    };

    await versionFour.table("events").put(event);
    await versionFour.table("deposits").put(deposit);
    await versionFour.table("sources").put(source);
    await versionFour.table("strike-keys").put(strikeKey);
    await versionFour.table("addresses").put(address);
    await versionFour.table("utxos").put(utxo);
    versionFour.close();

    await db.open();

    expect(db.verno).toBe(9);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].get(strikeKey.sourceId)).toEqual(strikeKey);
    expect(await db.addresses.get(address.id)).toEqual(address);
    expect(await db.utxos.get(utxo.id)).toEqual(utxo);
    expect(db.table("transfer-groups")).toBeDefined();
    expect(await db["transfer-groups"].toArray()).toEqual([]);
  });

  it("upgrades a version-5 database, rewriting the sats of its unpaired wallet-spend outflow", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionFive = await openAtVersion(5);

    const walletId = "src_version_five";
    const spendTxid = "e5".repeat(32);
    const event = makeAcquisition("evt_version_five");
    const deposit = makeDeposit("txn_version_five");
    const source = makeSource(walletId);
    const strikeKey = { sourceId: walletId, key: "v5-exchange-key" };
    const address = {
      id: "addr_version_five",
      walletId,
      chain: 0 as const,
      index: 0,
      address: "bc1qversionfive",
      derivationPath: "m/84'/0'/0'/0/0",
      used: false,
    };
    const spentRow = {
      id: "utxo_version_five_spent",
      walletId,
      addressId: address.id,
      txid: "e6".repeat(32),
      vout: 0,
      valueSats: 120_000,
      blockHeight: 800_000,
      blockTime: 1_700_000_000_000,
      linkedEventId: null,
      spentByTxid: spendTxid,
      spentBlockHeight: 800_010,
      spentBlockTime: 1_700_000_060_000,
      spentFeeSats: 1_000,
    };
    const changeRow = {
      id: "utxo_version_five_change",
      walletId,
      addressId: address.id,
      txid: spendTxid,
      vout: 1,
      valueSats: 69_000,
      blockHeight: 800_010,
      blockTime: 1_700_000_060_000,
      linkedEventId: null,
      spentByTxid: null,
      spentBlockHeight: null,
      spentBlockTime: null,
      spentFeeSats: null,
    };
    const group = {
      id: "grp_version_five",
      createdAt: 100,
      updatedAt: 100,
      outflowEventIds: ["evt_self_transfer_out"],
      inflowEventIds: ["evt_self_transfer_in"],
      redecidedInflowIds: [],
    };
    const externalId = `${walletId}:${spendTxid}`;
    const outflow = {
      id: makeLedgerEventId(LEDGER_EVENT_ID_NAMESPACE.walletSpend, externalId),
      type: "selfTransferOut" as const,
      occurredAt: 1_700_000_060_000,
      updatedAt: 1_600_000_000_000,
      settlementCurrency: "USD" as const,
      sats: 120_000,
      feeSats: 1_000,
      description: null,
      note: null,
      sourceId: walletId,
      sourceLabel: "Version five wallet",
      counterparty: null,
      externalId,
      txid: spendTxid,
      pairingStatus: "pending" as const,
      pairedEventId: null,
    };

    await versionFive.table("events").bulkPut([event, outflow]);
    await versionFive.table("deposits").put(deposit);
    await versionFive.table("sources").put(source);
    await versionFive.table("strike-keys").put(strikeKey);
    await versionFive.table("addresses").put(address);
    await versionFive.table("utxos").bulkPut([spentRow, changeRow]);
    await versionFive.table("transfer-groups").put(group);
    versionFive.close();

    await db.open();

    expect(db.verno).toBe(9);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].get(strikeKey.sourceId)).toEqual(strikeKey);
    expect(await db.addresses.get(address.id)).toEqual(address);
    expect(await db.utxos.get(spentRow.id)).toEqual(spentRow);
    expect(await db.utxos.get(changeRow.id)).toEqual(changeRow);
    expect(await db["transfer-groups"].get(group.id)).toEqual(group);
    expect(await db.events.get(outflow.id)).toEqual({
      ...outflow,
      sats: 51_000,
    });
    expect(await db.events.count()).toBe(2);

    db.close();
    await db.open();

    expect(await db.events.get(outflow.id)).toEqual({
      ...outflow,
      sats: 51_000,
    });
  });

  it("C14 — upgrades a version-6 database, keeping a row of each of its seven stores and adding an empty deleted-events", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionSix = await openAtVersion(6);
    const walletId = "src_version_six";
    const event = makeAcquisition("evt_version_six");
    const deposit = makeDeposit("txn_version_six");
    const source = makeSource(walletId);
    const strikeKey = { sourceId: walletId, key: "v6-exchange-key" };
    const address = {
      id: "addr_version_six",
      walletId,
      chain: 0 as const,
      index: 0,
      address: "bc1qversionsix",
      derivationPath: "m/84'/0'/0'/0/0",
      used: false,
    };
    const utxo = {
      id: "utxo_version_six",
      walletId,
      addressId: address.id,
      txid: "f6".repeat(32),
      vout: 0,
      valueSats: 90_000,
      blockHeight: 810_000,
      blockTime: 1_710_000_000_000,
      linkedEventId: null,
      spentByTxid: null,
      spentBlockHeight: null,
      spentBlockTime: null,
      spentFeeSats: null,
    };
    const group = {
      id: "grp_version_six",
      createdAt: 100,
      updatedAt: 100,
      outflowEventIds: ["evt_self_transfer_out"],
      inflowEventIds: ["evt_self_transfer_in"],
      redecidedInflowIds: [],
    };

    expect(versionSix.verno).toBe(6);

    await versionSix.table("events").put(event);
    await versionSix.table("deposits").put(deposit);
    await versionSix.table("sources").put(source);
    await versionSix.table("strike-keys").put(strikeKey);
    await versionSix.table("addresses").put(address);
    await versionSix.table("utxos").put(utxo);
    await versionSix.table("transfer-groups").put(group);
    versionSix.close();

    await db.open();

    expect(db.verno).toBe(9);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].get(strikeKey.sourceId)).toEqual(strikeKey);
    expect(await db.addresses.get(address.id)).toEqual(address);
    expect(await db.utxos.get(utxo.id)).toEqual(utxo);
    expect(await db["transfer-groups"].get(group.id)).toEqual(group);
    expect(await db["deleted-events"].toArray()).toEqual([]);
  });

  it("opens a version-7 database at version 9 with every stored row preserved and empty statements and prices stores", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionSeven = await openAtVersion(7);
    const walletId = "src_version_seven";
    const event = makeAcquisition("evt_version_seven");
    const deposit = makeDeposit("txn_version_seven");
    const source = makeSource(walletId);
    const strikeKey = { sourceId: walletId, key: "v7-exchange-key" };
    const address = {
      id: "addr_version_seven",
      walletId,
      chain: 0 as const,
      index: 0,
      address: "bc1qversionseven",
      derivationPath: "m/84'/0'/0'/0/0",
      used: false,
    };
    const utxo = {
      id: "utxo_version_seven",
      walletId,
      addressId: address.id,
      txid: "17".repeat(32),
      vout: 0,
      valueSats: 70_000,
      blockHeight: 820_000,
      blockTime: 1_720_000_000_000,
      linkedEventId: null,
      spentByTxid: null,
      spentBlockHeight: null,
      spentBlockTime: null,
      spentFeeSats: null,
    };
    const group = {
      id: "grp_version_seven",
      createdAt: 100,
      updatedAt: 100,
      outflowEventIds: ["evt_version_seven_out"],
      inflowEventIds: ["evt_version_seven_in"],
      redecidedInflowIds: [],
    };
    const deletedEvent = { id: "evt_version_seven_deleted", deletedAt: 120 };

    expect(versionSeven.verno).toBe(7);

    await versionSeven.table("events").put(event);
    await versionSeven.table("deposits").put(deposit);
    await versionSeven.table("sources").put(source);
    await versionSeven.table("strike-keys").put(strikeKey);
    await versionSeven.table("addresses").put(address);
    await versionSeven.table("utxos").put(utxo);
    await versionSeven.table("transfer-groups").put(group);
    await versionSeven.table("deleted-events").put(deletedEvent);
    versionSeven.close();

    await db.open();

    expect(db.verno).toBe(9);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].get(strikeKey.sourceId)).toEqual(strikeKey);
    expect(await db.addresses.get(address.id)).toEqual(address);
    expect(await db.utxos.get(utxo.id)).toEqual(utxo);
    expect(await db["transfer-groups"].get(group.id)).toEqual(group);
    expect(await db["deleted-events"].get(deletedEvent.id)).toEqual(
      deletedEvent,
    );
    expect(await db.statements.toArray()).toEqual([]);
    expect(await db.prices.toArray()).toEqual([]);
  });

  it("C17 — upgrades a version-8 database, keeping every store and declaring an empty prices store", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionEight = await openAtVersion(8);
    const walletId = "src_version_eight";
    const event = makeAcquisition("evt_version_eight");
    const deposit = makeDeposit("txn_version_eight");
    const source = makeSource(walletId);
    const strikeKey = { sourceId: walletId, key: "v8-exchange-key" };
    const address = {
      id: "addr_version_eight",
      walletId,
      chain: 0 as const,
      index: 0,
      address: "bc1qversioneight",
      derivationPath: "m/84'/0'/0'/0/0",
      used: false,
    };
    const utxo = {
      id: "utxo_version_eight",
      walletId,
      addressId: address.id,
      txid: "18".repeat(32),
      vout: 0,
      valueSats: 60_000,
      blockHeight: 830_000,
      blockTime: 1_730_000_000_000,
      linkedEventId: null,
      spentByTxid: null,
      spentBlockHeight: null,
      spentBlockTime: null,
      spentFeeSats: null,
    };
    const group = {
      id: "grp_version_eight",
      createdAt: 100,
      updatedAt: 100,
      outflowEventIds: ["evt_version_eight_out"],
      inflowEventIds: ["evt_version_eight_in"],
      redecidedInflowIds: [],
    };
    const deletedEvent = { id: "evt_version_eight_deleted", deletedAt: 120 };
    const statement = {
      sourceId: walletId,
      fileName: "strike-2026-01.csv",
      format: "strike" as const,
      importedAt: 1_760_000_000_000,
      period: { from: 1_757_000_000_000, to: 1_759_000_000_000 },
      unrecognisedRows: [],
    };

    expect(versionEight.verno).toBe(8);

    await versionEight.table("events").put(event);
    await versionEight.table("deposits").put(deposit);
    await versionEight.table("sources").put(source);
    await versionEight.table("strike-keys").put(strikeKey);
    await versionEight.table("addresses").put(address);
    await versionEight.table("utxos").put(utxo);
    await versionEight.table("transfer-groups").put(group);
    await versionEight.table("deleted-events").put(deletedEvent);
    await versionEight.table("statements").put(statement);
    versionEight.close();

    await db.open();

    expect(db.verno).toBe(9);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].get(strikeKey.sourceId)).toEqual(strikeKey);
    expect(await db.addresses.get(address.id)).toEqual(address);
    expect(await db.utxos.get(utxo.id)).toEqual(utxo);
    expect(await db["transfer-groups"].get(group.id)).toEqual(group);
    expect(await db["deleted-events"].get(deletedEvent.id)).toEqual(
      deletedEvent,
    );
    expect(
      await db.statements.get([statement.sourceId, statement.fileName]),
    ).toEqual(statement);
    expect(await db.prices.toArray()).toEqual([]);
  });
});
