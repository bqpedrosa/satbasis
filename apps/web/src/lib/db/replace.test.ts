import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredStrikeKey } from "@/lib/db/client";
import {
  makeAcquisitionEvent,
  makeDeposit,
  makeLedgerEvents,
  makeSource,
} from "../../test/backup-fixtures";
import { db } from "./client";
import { replaceStores } from "./replace";

const clearAll = async (): Promise<void> => {
  await db.events.clear();
  await db.deposits.clear();
  await db.sources.clear();
  await db["strike-keys"].clear();
};

const snapshot = async () => ({
  events: await db.events.toArray(),
  deposits: await db.deposits.toArray(),
  sources: await db.sources.toArray(),
  strikeKeys: await db["strike-keys"].toArray(),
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
    });

    expect(await snapshot()).toEqual({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
    });
  });

  it("rolls every store back when a write fails part-way through", async () => {
    await db.events.bulkPut(makeLedgerEvents());
    await db.deposits.put(makeDeposit());
    await db.sources.bulkPut([makeSource()]);
    await db["strike-keys"].put({ sourceId: "src_wallet", key: "stored-key" });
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
      }),
    ).rejects.toThrow();

    expect(await snapshot()).toEqual(before);
  });

  it("opens one read-write transaction over all four stores", async () => {
    const transaction = vi.spyOn(db, "transaction");

    await replaceStores({
      events: [],
      deposits: [],
      sources: [],
      strikeKeys: [],
    });

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledWith(
      "rw",
      db.events,
      db.deposits,
      db.sources,
      db["strike-keys"],
      expect.any(Function),
    );

    transaction.mockRestore();
  });

  it("declares no schema version of its own", () => {
    expect(db.verno).toBe(3);
    expect(db.tables.map((table) => table.name).sort()).toEqual([
      "deposits",
      "events",
      "sources",
      "strike-keys",
    ]);
  });
});
