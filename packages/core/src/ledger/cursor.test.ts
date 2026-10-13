import { describe, expect, it } from "vitest";
import { decodeLedgerEventCursor, encodeLedgerEventCursor } from "./cursor";

describe("encodeLedgerEventCursor", () => {
  it("encodes the occurredAt and id pair as opaque base64", () => {
    expect(encodeLedgerEventCursor([1_700_000_000_000, "evt_a"])).toBe(
      "WzE3MDAwMDAwMDAwMDAsImV2dF9hIl0=",
    );
  });
});

describe("decodeLedgerEventCursor", () => {
  it("round-trips an occurredAt and id pair", () => {
    expect(decodeLedgerEventCursor(encodeLedgerEventCursor([1, "a"]))).toEqual([
      1,
      "a",
    ]);
  });

  it("rejects a value that is not base64", () => {
    expect(() => decodeLedgerEventCursor("not base64!")).toThrow(
      "Invalid ledger event cursor",
    );
  });

  it("rejects base64 that is not JSON", () => {
    expect(() => decodeLedgerEventCursor("bm9wZQ==")).toThrow(
      "Invalid ledger event cursor",
    );
  });

  it("rejects JSON that is not a two element array", () => {
    expect(() => decodeLedgerEventCursor("NDI=")).toThrow();
    expect(() => decodeLedgerEventCursor("WzFd")).toThrow();
    expect(() => decodeLedgerEventCursor("WzEsImEiLG51bGxd")).toThrow();
  });

  it("rejects a pair whose fields are not a number and a string", () => {
    expect(() => decodeLedgerEventCursor("WyJhIiwiYiJd")).toThrow();
    expect(() => decodeLedgerEventCursor("WzEsMl0=")).toThrow();
    expect(() =>
      decodeLedgerEventCursor("eyJvY2N1cnJlZEF0IjoxLCJpZCI6ImEifQ=="),
    ).toThrow();
  });
});
