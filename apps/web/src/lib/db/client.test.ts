import "fake-indexeddb/auto";
import type { AcquisitionEvent, Source, StrikeCsvDeposit } from "@zk-sats/core";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import {
  ADDRESSES_STORE,
  DATABASE_NAME,
  DEPOSITS_STORE,
  db,
  EVENTS_STORE,
  SOURCES_STORE,
  STRIKE_KEYS_STORE,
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

describe("ledger database schema", () => {
  it("declares version 4 with the events, deposits, sources, strike-keys, addresses and utxos stores", () => {
    expect(db.verno).toBe(4);
    expect(db.events.schema.primKey.name).toBe("id");
    expect(db.deposits.schema.primKey.name).toBe("transactionId");
    expect(db.sources.schema.primKey.name).toBe("id");
    expect(db["strike-keys"].schema.primKey.name).toBe(STRIKE_KEYS_STORE);
    expect(db.addresses.schema.primKey.name).toBe("id");
    expect(db.utxos.schema.primKey.name).toBe("id");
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

  it("repeats every store version 3 declared beside the two new ones", () => {
    const declared = db.tables.map((table) => table.name).sort();

    expect(declared).toEqual([
      "addresses",
      "deposits",
      "events",
      "sources",
      "strike-keys",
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
  });

  it("keeps the database name that holds the stored ledger", () => {
    expect(DATABASE_NAME).toBe("zk-sats");
  });

  it("upgrades a version-1 database without losing events or deposits", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionOne = new Dexie(DATABASE_NAME);
    versionOne.version(1).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
    });
    await versionOne.open();

    const event = makeAcquisition("evt_version_one");
    const deposit = makeDeposit("txn_version_one");

    await versionOne.table("events").put(event);
    await versionOne.table("deposits").put(deposit);
    versionOne.close();

    await db.open();

    expect(db.verno).toBe(4);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.toArray()).toEqual([]);
    expect(await db["strike-keys"].toArray()).toEqual([]);
    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
  });

  it("upgrades a version-3 database that was upgraded from version 1, keeping every store", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionOne = new Dexie(DATABASE_NAME);
    versionOne.version(1).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
    });
    await versionOne.open();
    versionOne.close();

    const versionThree = new Dexie(DATABASE_NAME);
    versionThree.version(1).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
    });
    versionThree.version(2).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
      sources: SOURCES_STORE,
    });
    versionThree.version(3).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
      sources: SOURCES_STORE,
      "strike-keys": STRIKE_KEYS_STORE,
    });
    await versionThree.open();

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

    expect(db.verno).toBe(4);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].get(strikeKey.sourceId)).toEqual(strikeKey);
    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
  });

  it("upgrades a version-2 database without losing events, deposits or sources", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionTwo = new Dexie(DATABASE_NAME);
    versionTwo.version(1).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
    });
    versionTwo.version(2).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
      sources: SOURCES_STORE,
    });
    await versionTwo.open();

    const event = makeAcquisition("evt_version_two");
    const deposit = makeDeposit("txn_version_two");
    const source = makeSource("src_version_two");

    await versionTwo.table("events").put(event);
    await versionTwo.table("deposits").put(deposit);
    await versionTwo.table("sources").put(source);
    versionTwo.close();

    await db.open();

    expect(db.verno).toBe(4);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].toArray()).toEqual([]);
    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
  });

  it("upgrades a version-3 database without losing a row of any of its four stores", async () => {
    db.close();
    await Dexie.delete(DATABASE_NAME);

    const versionThree = new Dexie(DATABASE_NAME);
    versionThree.version(1).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
    });
    versionThree.version(2).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
      sources: SOURCES_STORE,
    });
    versionThree.version(3).stores({
      events: EVENTS_STORE,
      deposits: DEPOSITS_STORE,
      sources: SOURCES_STORE,
      "strike-keys": STRIKE_KEYS_STORE,
    });
    await versionThree.open();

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

    expect(db.verno).toBe(4);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].get(strikeKey.sourceId)).toEqual(strikeKey);
    expect(await db.addresses.toArray()).toEqual([]);
    expect(await db.utxos.toArray()).toEqual([]);
  });
});
