import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../contract";
import {
  makeAcquisition,
  makeUnknownBasisAcquisition,
} from "../test/ledger-events";
import { valuationCurrency } from "./valuation";

describe("the ledger's valuation currency", () => {
  it("reads the log's one currency when the contract supports it", () => {
    const events = [
      makeAcquisition({ id: "evt_one", settlementCurrency: "EUR" }),
      makeUnknownBasisAcquisition({
        id: "evt_two",
        settlementCurrency: "EUR",
      }),
    ];

    expect(valuationCurrency(events, "USD")).toEqual({
      kind: "ledger",
      currency: "EUR",
    });
  });

  it("answers the preference itself for an empty log", () => {
    expect(valuationCurrency([], "EUR")).toEqual({
      kind: "preference",
      currency: "EUR",
    });
    expect(valuationCurrency([], "USD")).toEqual({
      kind: "preference",
      currency: "USD",
    });
  });

  it("answers the preference when the log carries two currencies", () => {
    const events = [
      makeAcquisition({ id: "evt_eur", settlementCurrency: "EUR" }),
      makeAcquisition({ id: "evt_usd", settlementCurrency: "USD" }),
    ];

    expect(valuationCurrency(events, "EUR")).toEqual({
      kind: "preference",
      currency: "EUR",
    });
  });

  it("answers the preference when the log's one currency has no price pair", () => {
    const events = [
      makeAcquisition({ id: "evt_gbp", settlementCurrency: "GBP" }),
    ];

    expect(valuationCurrency(events, "USD")).toEqual({
      kind: "preference",
      currency: "USD",
    });
  });

  it("records where the currency came from, not whether it differs", () => {
    const events = [makeAcquisition({ settlementCurrency: "USD" })];

    expect(valuationCurrency(events, "USD")).toEqual({
      kind: "ledger",
      currency: "USD",
    });
  });

  it("neither mutates the log nor varies between calls", () => {
    const events: readonly LedgerEvent[] = Object.freeze([
      Object.freeze(
        makeAcquisition({ id: "evt_a", settlementCurrency: "EUR" }),
      ),
      Object.freeze(
        makeAcquisition({ id: "evt_b", settlementCurrency: "EUR" }),
      ),
    ]);

    const first = valuationCurrency(events, "USD");

    expect(valuationCurrency(events, "USD")).toEqual(first);
    expect(events).toHaveLength(2);
    expect(events.map((event) => event.id)).toEqual(["evt_a", "evt_b"]);
  });
});
