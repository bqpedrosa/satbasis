import { describe, expect, it } from "vitest";
import {
  makeStrikeBalance,
  makeStrikeCsvDeposit,
  makeStrikeDepositItem,
} from "../fixtures";
import { makeAcquisition } from "../test/ledger-events";
import { buildReconciliationRecord } from "./record";

const STRIKE_SOURCE = "src_strike";
const CHECKED_AT = 1_760_000_000_000;

const BTC_ROW = makeStrikeBalance({
  current: "0.00120000",
  pending: "0.00010000",
  available: "0.00110000",
  total: "0.00120000",
  stacks: [{ name: "Vacation", amount: "0.00050000" }],
});

const STORED_DEPOSIT = makeStrikeCsvDeposit();

const completed = makeStrikeDepositItem;

const build = (
  input: Partial<Parameters<typeof buildReconciliationRecord>[0]> = {},
) =>
  buildReconciliationRecord({
    sourceId: STRIKE_SOURCE,
    checkedAt: CHECKED_AT,
    balances: [BTC_ROW],
    deposits: [completed()],
    events: [makeAcquisition({ sats: 170_000, sourceId: STRIKE_SOURCE })],
    groups: [],
    ...input,
  });

describe("buildReconciliationRecord", () => {
  it("carries the figures, the Stack pairs and the host's deposit entries, and nothing derived", () => {
    const outcome = build();

    expect(outcome).toEqual({
      ok: true,
      record: {
        sourceId: STRIKE_SOURCE,
        checkedAt: CHECKED_AT,
        ledgerSats: 170_000,
        currentSats: 120_000,
        pendingSats: 10_000,
        reservedSats: 0,
        outgoingSats: 0,
        availableSats: 110_000,
        stacks: [{ name: "Vacation", sats: 50_000 }],
        exchangeDeposits: [
          {
            id: STORED_DEPOSIT.transactionId,
            amount: "100.00",
            currency: "USD",
          },
        ],
      },
    });
  });

  it("refuses an answer whose BTC row the app cannot hold and writes no record", () => {
    expect(
      build({ balances: [{ ...BTC_ROW, current: "0.000000001" }] }),
    ).toEqual({ ok: false, reason: "unusable" });
  });

  it("keeps no deposit the record's comparison never reads", () => {
    const outcome = build({
      deposits: [completed(), completed({ id: "pending", state: "PENDING" })],
    });

    expect(outcome).toMatchObject({
      ok: true,
      record: { exchangeDeposits: [{ id: STORED_DEPOSIT.transactionId }] },
    });
  });

  it("mutates neither the payloads nor the events it is handed", () => {
    const balances = [BTC_ROW];
    const deposits = [completed()];
    const events = [
      makeAcquisition({ sats: 170_000, sourceId: STRIKE_SOURCE }),
    ];

    build({ balances, deposits, events });

    expect(balances).toEqual([BTC_ROW]);
    expect(deposits).toEqual([completed()]);
    expect(events).toEqual([
      makeAcquisition({ sats: 170_000, sourceId: STRIKE_SOURCE }),
    ]);
  });
});
