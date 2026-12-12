import { describe, expect, it } from "vitest";
import { makeStrikeBalance, makeStrikeDepositItem } from "../fixtures";
import recordedBalances from "./fixtures/balances.json";
import recordedDeposits from "./fixtures/deposits.json";
import {
  balancesPayloadSchema,
  depositsPayloadSchema,
  parseMinorUnits,
  parseSats,
} from "./index";

const BTC_ROW = makeStrikeBalance();
const DEPOSIT_ITEM = makeStrikeDepositItem();

describe("parseSats", () => {
  it("keeps a padded decimal as a whole number of sats", () => {
    expect(parseSats("0.00118500000")).toBe(118_500);
  });

  it("reads a whole number and a zero alike", () => {
    expect(parseSats("1")).toBe(100_000_000);
    expect(parseSats("0.00000000")).toBe(0);
  });

  it("refuses a figure holding more precision than a sat", () => {
    expect(parseSats("0.001185000001")).toBeNull();
  });

  it("refuses a signed or non-decimal figure", () => {
    expect(parseSats("-0.001")).toBeNull();
    expect(parseSats("+0.001")).toBeNull();
    expect(parseSats("1,5")).toBeNull();
    expect(parseSats("")).toBeNull();
  });
});

describe("parseMinorUnits", () => {
  it("keeps a fiat figure in its own minor unit", () => {
    expect(parseMinorUnits("100.00", 2)).toBe(10_000);
    expect(parseMinorUnits("100.5", 2)).toBe(10_050);
  });

  it("refuses more precision than the currency holds", () => {
    expect(parseMinorUnits("100.001", 2)).toBeNull();
  });
});

describe("balancesPayloadSchema", () => {
  it("parses the recorded authenticated payload", () => {
    const parsed = balancesPayloadSchema.safeParse(recordedBalances);

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.map((row) => row.currency)).toEqual(["BTC", "EUR"]);
    expect(parsed.data[0]?.current).toBe("0");
    expect(parsed.data[0]?.stacks).toEqual([]);
    expect(parsed.data[1]?.stacks).toBeUndefined();
  });

  it("parses a row carrying every documented figure and its Stacks", () => {
    const parsed = balancesPayloadSchema.safeParse([
      { ...BTC_ROW, stacks: [{ name: "Vacation", amount: "0.0005" }] },
    ]);

    expect(parsed.success).toBe(true);
  });

  it("refuses a row missing a figure the payload documents", () => {
    const missing: Record<string, unknown> = { ...BTC_ROW };

    delete missing.reserved;

    expect(balancesPayloadSchema.safeParse([missing]).success).toBe(false);
  });

  it("refuses a malformed fiat row rather than skipping it", () => {
    const usd: Record<string, unknown> = {
      currency: "USD",
      current: "100.00",
      pending: "0.00",
      outgoing: "0.00",
      reserved: "0.00",
      available: "100.00",
    };

    expect(balancesPayloadSchema.safeParse([usd]).success).toBe(false);
    expect(
      balancesPayloadSchema.safeParse([{ ...usd, total: "100.00" }]).success,
    ).toBe(true);
  });

  it("refuses a Stack whose name or amount is not a string", () => {
    expect(
      balancesPayloadSchema.safeParse([
        { ...BTC_ROW, stacks: [{ name: 42, amount: "0.0005" }] },
      ]).success,
    ).toBe(false);
    expect(
      balancesPayloadSchema.safeParse([
        { ...BTC_ROW, stacks: [{ name: "Vacation", amount: null }] },
      ]).success,
    ).toBe(false);
  });

  it("refuses a body that is not an array of rows", () => {
    expect(balancesPayloadSchema.safeParse({ data: [BTC_ROW] }).success).toBe(
      false,
    );
  });
});

describe("depositsPayloadSchema", () => {
  it("parses the recorded authenticated payload", () => {
    const parsed = depositsPayloadSchema.safeParse(recordedDeposits);

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.count).toBe(parsed.data.items.length);
    expect(parsed.data.items.length).toBeGreaterThan(0);
    expect(parsed.data.items.every((item) => item.state === "COMPLETED")).toBe(
      true,
    );
    expect(
      parsed.data.items.every((item) => item.failureReason === undefined),
    ).toBe(true);
  });

  it("parses a page of deposits", () => {
    expect(
      depositsPayloadSchema.safeParse({
        items: [DEPOSIT_ITEM],
        count: 1,
        isCountUnknown: false,
      }).success,
    ).toBe(true);
  });

  it("refuses an item missing a required field", () => {
    const missing: Record<string, unknown> = { ...DEPOSIT_ITEM };

    delete missing.totalAmount;

    expect(
      depositsPayloadSchema.safeParse({
        items: [missing],
        count: 1,
        isCountUnknown: false,
      }).success,
    ).toBe(false);
  });

  it("refuses a state outside the five the host documents", () => {
    expect(
      depositsPayloadSchema.safeParse({
        items: [{ ...DEPOSIT_ITEM, state: "SETTLED" }],
        count: 1,
        isCountUnknown: false,
      }).success,
    ).toBe(false);
  });
});
