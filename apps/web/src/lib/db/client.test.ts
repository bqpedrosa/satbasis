import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { db } from "./client";

describe("ledger database schema", () => {
  it("declares version 1 with the events and deposits stores", () => {
    expect(db.verno).toBe(1);
    expect(db.events.schema.primKey.name).toBe("id");
    expect(db.deposits.schema.primKey.name).toBe("transactionId");
  });

  it("indexes events by occurredAt then id, by type then occurredAt then id, and by txid", () => {
    const indexes = db.events.schema.indexes.map((index) => index.name).sort();

    expect(indexes).toEqual(
      ["[occurredAt+id]", "[type+occurredAt+id]", "txid"].sort(),
    );
  });
});
