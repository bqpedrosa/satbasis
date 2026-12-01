import { describe, expect, it } from "vitest";
import { makeStrikeCsvDeposit, makeStrikeDepositItem } from "../fixtures";
import { readReconciliationVisit } from "./read-visit";
import type { ReconciliationRecord } from "./record";

const STRIKE_SOURCE = "src_strike";

const COMPLETED_DEPOSIT = makeStrikeDepositItem();

const record = (
  overrides: Partial<ReconciliationRecord> = {},
): ReconciliationRecord => ({
  sourceId: STRIKE_SOURCE,
  checkedAt: 1_760_000_000_000,
  ledgerSats: 118_500,
  currentSats: 118_500,
  pendingSats: 0,
  reservedSats: 0,
  outgoingSats: 0,
  availableSats: 118_500,
  stacks: [],
  exchangeDeposits: [
    {
      id: COMPLETED_DEPOSIT.id,
      amount: COMPLETED_DEPOSIT.amount.amount,
      currency: COMPLETED_DEPOSIT.amount.currency,
    },
  ],
  ...overrides,
});

const storedDeposit = makeStrikeCsvDeposit;

describe("readReconciliationVisit", () => {
  it("states the difference and the Stack total from the stored record", () => {
    const visit = readReconciliationVisit(
      record({
        currentSats: 120_000,
        ledgerSats: 170_000,
        stacks: [
          { name: "Vacation", sats: 40_000 },
          { name: "Taxes", sats: 10_000 },
        ],
      }),
      [],
    );

    expect(visit).toMatchObject({
      stackTotalSats: 50_000,
      exchangeTotalSats: 170_000,
      differenceSats: 0,
    });
  });

  it("reads a statement imported after the check as matched", () => {
    const before = readReconciliationVisit(record(), []);
    const after = readReconciliationVisit(record(), [storedDeposit()]);

    expect(before.deposits[0]).toMatchObject({
      storedAmountMinor: null,
      currencyMatches: null,
    });
    expect(after.deposits[0]).toMatchObject({
      storedAmountMinor: 10_000,
      currencyMatches: true,
      amountMatches: true,
    });
  });

  it("claims nothing about a stored deposit the record does not hold", () => {
    const visit = readReconciliationVisit(record(), [
      storedDeposit({ transactionId: "not-at-the-exchange" }),
    ]);

    expect(visit.deposits.map((line) => line.id)).toEqual([
      COMPLETED_DEPOSIT.id,
    ]);
  });

  it("mutates neither the record nor the deposits it is handed", () => {
    const stored = [storedDeposit()];
    const given = record();
    const recordBefore = structuredClone(given);
    const depositsBefore = structuredClone(stored);

    readReconciliationVisit(given, stored);

    expect(given).toEqual(recordBefore);
    expect(stored).toEqual(depositsBefore);
  });
});
