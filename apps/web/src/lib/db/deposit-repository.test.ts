import "fake-indexeddb/auto";
import type { StrikeCsvDeposit } from "@satbasis/core";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./client";
import { depositRepository, listDeposits, upsertDeposits } from "./index";

const makeDeposit = (
  overrides: Partial<StrikeCsvDeposit> = {},
): StrikeCsvDeposit => ({
  transactionId: "txn_1",
  occurredAt: 100,
  settlementCurrency: "USD",
  amountMinor: 1_000,
  ...overrides,
});

beforeEach(async () => {
  await db.open();
  await db.deposits.clear();
});

describe("upsertDeposits and listDeposits", () => {
  it("round-trips a deposit", async () => {
    const deposit = makeDeposit();

    await upsertDeposits([deposit]);

    expect(await listDeposits()).toEqual([deposit]);
  });

  it("deduplicates on transactionId, replacing the stored deposit", async () => {
    await upsertDeposits([makeDeposit({ transactionId: "txn_1" })]);
    await upsertDeposits([
      makeDeposit({ transactionId: "txn_1", amountMinor: 2_000 }),
      makeDeposit({ transactionId: "txn_2", occurredAt: 200 }),
    ]);

    const deposits = await listDeposits();

    expect(deposits).toHaveLength(2);
    expect(
      deposits.find((deposit) => deposit.transactionId === "txn_1")
        ?.amountMinor,
    ).toBe(2_000);
  });
});

describe("depositRepository", () => {
  it("implements the deposit repository port", async () => {
    await depositRepository.upsertDeposits([makeDeposit()]);

    expect(await depositRepository.listDeposits()).toHaveLength(1);
  });
});
