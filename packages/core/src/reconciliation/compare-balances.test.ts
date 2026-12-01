import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../contract";
import { makeStrikeBalance } from "../fixtures";
import type { StrikeBalanceRow } from "../strike";
import { makeAcquisition, makeDisposal } from "../test/ledger-events";
import { compareBalances } from "./compare-balances";

const btcRow = makeStrikeBalance;

const USD_ROW = {
  currency: "USD",
  current: "0.00",
  pending: "0.00",
  outgoing: "0.00",
  reserved: "0.00",
  available: "0.00",
  total: "0.00",
};

const STRIKE_SOURCE = "src_strike";

const compare = (
  balances: readonly StrikeBalanceRow[],
  events: readonly LedgerEvent[] = [
    makeAcquisition({ sats: 118_500, sourceId: STRIKE_SOURCE }),
  ],
) =>
  compareBalances({
    balances,
    events,
    groups: [],
    sourceId: STRIKE_SOURCE,
  });

describe("compareBalances", () => {
  it("reads a match for 118 500 sats of open lots against current 0.00118500 with no Stacks", () => {
    expect(compare([btcRow(), USD_ROW])).toEqual({
      ok: true,
      currentSats: 118_500,
      pendingSats: 0,
      reservedSats: 0,
      outgoingSats: 0,
      availableSats: 118_500,
      stacks: [],
      exchangeSats: 118_500,
      ledgerSats: 118_500,
      differenceSats: 0,
    });
  });

  it("adds every open Stack to current so an account with a Stack reads a match", () => {
    const comparison = compare(
      [
        btcRow({
          current: "0.00120000",
          stacks: [{ name: "Vacation", amount: "0.00050000" }],
        }),
      ],
      [makeAcquisition({ sats: 170_000, sourceId: STRIKE_SOURCE })],
    );

    expect(comparison).toMatchObject({
      ok: true,
      currentSats: 120_000,
      stacks: [{ name: "Vacation", sats: 50_000 }],
      exchangeSats: 170_000,
      ledgerSats: 170_000,
      differenceSats: 0,
    });
  });

  it("reports the app's figure minus the exchange figure", () => {
    const comparison = compare([btcRow({ current: "0.00120000" })]);

    expect(comparison).toMatchObject({
      ledgerSats: 118_500,
      exchangeSats: 120_000,
      differenceSats: -1_500,
    });
  });

  it("names the four explanatory figures beside a difference", () => {
    const comparison = compare([
      btcRow({
        current: "0.00120000",
        pending: "0.00010000",
        reserved: "0.00020000",
        outgoing: "0.00030000",
        available: "0.00070000",
      }),
    ]);

    expect(comparison).toMatchObject({
      pendingSats: 10_000,
      reservedSats: 20_000,
      outgoingSats: 30_000,
      availableSats: 70_000,
    });
  });

  it("compares an absent BTC row against zero", () => {
    expect(compare([USD_ROW])).toEqual({
      ok: true,
      currentSats: 0,
      pendingSats: 0,
      reservedSats: 0,
      outgoingSats: 0,
      availableSats: 0,
      stacks: [],
      exchangeSats: 0,
      ledgerSats: 118_500,
      differenceSats: 118_500,
    });
  });

  it("ignores fiat and unknown currencies", () => {
    expect(
      compare([
        USD_ROW,
        { ...USD_ROW, currency: "EUR" },
        { ...USD_ROW, currency: "GBP" },
      ]),
    ).toEqual(compare([]));
  });

  it("counts only the open lots at the account", () => {
    const events = [
      makeAcquisition({
        id: "evt_buy",
        sats: 118_500,
        sourceId: STRIKE_SOURCE,
      }),
      makeAcquisition({ id: "evt_other", sats: 40_000, sourceId: "src_cold" }),
      makeDisposal({ id: "evt_sale", sats: 50_000, sourceId: STRIKE_SOURCE }),
    ];

    expect(compare([btcRow()], events)).toMatchObject({
      ledgerSats: 68_500,
    });
  });

  it("refuses two BTC rows", () => {
    expect(compare([btcRow(), btcRow()])).toEqual({
      ok: false,
      reason: "unusable",
    });
  });

  it("refuses an unusable figure on a BTC row", () => {
    const unusable = [
      makeStrikeBalance({ current: "0.000000001" }),
      makeStrikeBalance({ current: "-0.001" }),
      makeStrikeBalance({ pending: "0.000000001" }),
      makeStrikeBalance({ reserved: "-0.001" }),
      makeStrikeBalance({ outgoing: "not a figure" }),
      makeStrikeBalance({ available: "0.000000001" }),
    ];

    for (const row of unusable) {
      expect(compare([row])).toEqual({ ok: false, reason: "unusable" });
    }
  });

  it("refuses a Stack whose amount the app cannot hold", () => {
    expect(
      compare([
        btcRow({ stacks: [{ name: "Vacation", amount: "0.000000001" }] }),
      ]),
    ).toEqual({ ok: false, reason: "unusable" });
  });

  it("reads a padded Stack amount as whole sats", () => {
    const comparison = compare(
      [btcRow({ stacks: [{ name: "Vacation", amount: "0.00050000000" }] })],
      [makeAcquisition({ sats: 168_500, sourceId: STRIKE_SOURCE })],
    );

    expect(comparison).toMatchObject({
      stacks: [{ name: "Vacation", sats: 50_000 }],
      differenceSats: 0,
    });
  });
});
