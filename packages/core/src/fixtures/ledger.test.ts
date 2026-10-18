import { describe, expect, it } from "vitest";
import { makeDemoLedgerEvents } from "./ledger";
import { makeDemoSources } from "./sources";

describe("demo ledger fixtures", () => {
  it("gives every entry a source id that resolves to a seeded source", () => {
    const sourceIds = new Set(makeDemoSources().map((source) => source.id));
    const unresolved = makeDemoLedgerEvents().filter(
      (event) => event.sourceId !== null && !sourceIds.has(event.sourceId),
    );

    expect(unresolved).toEqual([]);
  });
});
