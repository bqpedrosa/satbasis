import { describe, expect, it } from "vitest";
import { makeStrikeCsvDeposit, makeStrikeDepositItem } from "../fixtures";
import {
  compareDepositLines,
  completedDepositEntries,
} from "./compare-deposits";

const depositItem = makeStrikeDepositItem;

const storedDeposit = makeStrikeCsvDeposit;

describe("completedDepositEntries", () => {
  it("keeps the completed deposit and drops every other state", () => {
    const entries = completedDepositEntries([
      depositItem(),
      depositItem({ id: "pending", state: "PENDING" }),
      depositItem({ id: "failed", state: "FAILED" }),
      depositItem({ id: "reversed", state: "REVERSED" }),
      depositItem({ id: "new", state: "NEW" }),
    ]);

    expect(entries).toEqual([
      {
        id: "c0ffee00-0000-4000-8000-000000000001",
        amount: "100.00",
        currency: "USD",
      },
    ]);
  });
});

describe("compareDepositLines", () => {
  it("reads a deposit the device stores as matched", () => {
    const lines = compareDepositLines(
      completedDepositEntries([depositItem()]),
      [storedDeposit()],
    );

    expect(lines).toEqual([
      {
        id: "c0ffee00-0000-4000-8000-000000000001",
        amount: "100.00",
        currency: "USD",
        storedAmountMinor: 10_000,
        storedCurrency: "USD",
        currencyMatches: true,
        amountMatches: true,
      },
    ]);
  });

  it("reports an id with no stored row as at the exchange and not imported", () => {
    const lines = compareDepositLines(
      completedDepositEntries([depositItem()]),
      [],
    );

    expect(lines[0]).toMatchObject({
      storedAmountMinor: null,
      storedCurrency: null,
      currencyMatches: null,
      amountMatches: null,
    });
  });

  it("reports an amount and a currency difference per field", () => {
    const [amount] = compareDepositLines(
      completedDepositEntries([depositItem()]),
      [storedDeposit({ amountMinor: 9_900 })],
    );
    const [currency] = compareDepositLines(
      completedDepositEntries([depositItem()]),
      [storedDeposit({ settlementCurrency: "EUR" })],
    );

    expect(amount).toMatchObject({
      amountMatches: false,
      currencyMatches: true,
    });
    expect(currency).toMatchObject({
      amountMatches: true,
      currencyMatches: false,
    });
  });

  it("ignores a fee and a total the stored row does not carry", () => {
    const [line] = compareDepositLines(
      completedDepositEntries([
        depositItem({
          fee: { amount: "5.00", currency: "USD" },
          totalAmount: { amount: "105.00", currency: "USD" },
        }),
      ]),
      [storedDeposit()],
    );

    expect(line).toMatchObject({ amountMatches: true, currencyMatches: true });
  });

  it("reports a matched id in an unsupported currency as a currency difference with no amount comparison", () => {
    const [line] = compareDepositLines(
      completedDepositEntries([
        depositItem({ amount: { amount: "100.00", currency: "GBP" } }),
      ]),
      [storedDeposit({ settlementCurrency: "GBP" })],
    );

    expect(line).toMatchObject({
      amountMatches: null,
      currencyMatches: false,
    });
  });
});
