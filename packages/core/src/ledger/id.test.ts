import { describe, expect, it } from "vitest";
import { makeLedgerEventId } from "./id";

describe("makeLedgerEventId", () => {
  it("is deterministic for the same source and external id", () => {
    expect(makeLedgerEventId("strike-csv", "abc")).toBe(
      makeLedgerEventId("strike-csv", "abc"),
    );
  });

  it("is a 32 character lowercase hex string", () => {
    expect(makeLedgerEventId("strike-csv", "abc")).toMatch(/^[0-9a-f]{32}$/);
  });

  it("changes with the external id", () => {
    expect(makeLedgerEventId("strike-csv", "abc")).not.toBe(
      makeLedgerEventId("strike-csv", "abd"),
    );
  });

  it("changes with the source kind", () => {
    expect(makeLedgerEventId("strike-csv", "abc")).not.toBe(
      makeLedgerEventId("strike-api", "abc"),
    );
  });
});
