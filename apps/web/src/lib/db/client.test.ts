import "fake-indexeddb/auto";
import type { AcquisitionEvent, StrikeCsvDeposit } from "@zk-sats/core";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import { DATABASE_NAME, DEPOSITS_STORE, db, EVENTS_STORE } from "./client";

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

describe("ledger database schema", () => {
  it("declares version 2 with the events, deposits and sources stores", () => {
    expect(db.verno).toBe(2);
    expect(db.events.schema.primKey.name).toBe("id");
    expect(db.deposits.schema.primKey.name).toBe("transactionId");
    expect(db.sources.schema.primKey.name).toBe("id");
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

    expect(db.verno).toBe(2);
    expect(await db.events.get(event.id)).toEqual(event);
    expect(await db.deposits.get(deposit.transactionId)).toEqual(deposit);
    expect(await db.sources.toArray()).toEqual([]);
  });
});
