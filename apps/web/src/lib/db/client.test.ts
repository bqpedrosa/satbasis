import "fake-indexeddb/auto";
import type { AcquisitionEvent, Source, StrikeCsvDeposit } from "@zk-sats/core";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import {
  DATABASE_NAME,
  DEPOSITS_STORE,
  db,
  EVENTS_STORE,
  SOURCES_STORE,
  STRIKE_KEYS_STORE,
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
  kind: "strike-api",
  label: "Strike",
  status: "active",
  lastSyncedAt: 100,
  lastError: null,
});

describe("ledger database schema", () => {
  it("declares version 3 with the events, deposits, sources and strike-keys stores", () => {
    expect(db.verno).toBe(3);
    expect(db.events.schema.primKey.name).toBe("id");
    expect(db.deposits.schema.primKey.name).toBe("transactionId");
    expect(db.sources.schema.primKey.name).toBe("id");
    expect(db["strike-keys"].schema.primKey.name).toBe(STRIKE_KEYS_STORE);
  });

  it("indexes events by occurredAt then id, by type then occurredAt then id, and by txid", () => {
    const indexes = db.events.schema.indexes.map((index) => index.name).sort();

    expect(indexes).toEqual(
      ["[occurredAt+id]", "[type+occurredAt+id]", "txid"].sort(),
    );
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

    expect(db.verno).toBe(3);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.toArray()).toEqual([]);
    expect(await db["strike-keys"].toArray()).toEqual([]);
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

    expect(db.verno).toBe(3);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.get(source.id)).toEqual(source);
    expect(await db["strike-keys"].toArray()).toEqual([]);
  });
});
