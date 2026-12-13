import { describe, expect, it } from "vitest";
import { makeLotFixture } from "../test/lots";
import {
  type Lot,
  matchStatementLag,
  type StatementLagInputs,
  type StatementLagMatch,
} from "./index";

const PERIOD_END = 10_000;
const CHECKED_AT = 20_000;
const ACQUIRED_AT = 15_000;

const candidate = (
  acquisitionEventId: string,
  satsRemaining: number,
  overrides: Partial<Lot> = {},
): Lot =>
  makeLotFixture({
    acquisitionEventId,
    acquiredAt: ACQUIRED_AT,
    sourceId: "wallet_src",
    sourceLabel: "Wallet",
    sats: satsRemaining,
    satsRemaining,
    basisMinor: null,
    basisProvenance: "unknown",
    ...overrides,
  });

const inputsFor = (
  lots: readonly Lot[],
  differenceSats: number,
  overrides: Partial<StatementLagInputs> = {},
): StatementLagInputs => ({
  lots,
  differenceSats,
  latestPeriodEnd: PERIOD_END,
  checkedAt: CHECKED_AT,
  walletSourceIds: ["wallet_src"],
  ...overrides,
});

describe("matchStatementLag", () => {
  it("explains the difference when one candidate subset lands within the fee allowance", () => {
    const first = candidate("evt_first", 600_000);
    const second = candidate("evt_second", 390_000);
    const decoy = candidate("evt_decoy", 100_000);

    const expected: StatementLagMatch = {
      explainedSats: 990_000,
      candidateLots: [first, second],
    };

    expect(
      matchStatementLag(inputsFor([first, second, decoy], 1_000_000)),
    ).toEqual(expected);
  });

  it("refuses when two different subsets both explain the difference", () => {
    const sameSumFirst = candidate("evt_same_first", 500_000);
    const sameSumSecond = candidate("evt_same_second", 500_000);

    expect(
      matchStatementLag(inputsFor([sameSumFirst, sameSumSecond], 500_000)),
    ).toBeNull();

    const nearLot = candidate("evt_near", 495_000);
    const exactLot = candidate("evt_exact", 500_000);

    expect(
      matchStatementLag(inputsFor([nearLot, exactLot], 500_000)),
    ).toBeNull();
  });

  it("refuses when the gap exceeds the allowance", () => {
    const largeGapLot = candidate("evt_large_gap", 99_000_000);

    expect(matchStatementLag(inputsFor([largeGapLot], 100_000_000))).toBeNull();

    const smallGapLot = candidate("evt_small_gap", 80_000);

    expect(matchStatementLag(inputsFor([smallGapLot], 100_000))).toBeNull();
  });

  it("allows the floor when the difference is small", () => {
    const lot = candidate("evt_floor", 492_000);

    expect(matchStatementLag(inputsFor([lot], 500_000))).toEqual({
      explainedSats: 492_000,
      candidateLots: [lot],
    });
  });

  it("strikes the allowance inclusively and floors one percent", () => {
    const boundaryLot = candidate("evt_boundary", 1_980_000);

    expect(matchStatementLag(inputsFor([boundaryLot], 2_000_000))).toEqual({
      explainedSats: 1_980_000,
      candidateLots: [boundaryLot],
    });

    const agreedLot = candidate("evt_agreed", 990_000);

    expect(matchStatementLag(inputsFor([agreedLot], 1_000_000))).toEqual({
      explainedSats: 990_000,
      candidateLots: [agreedLot],
    });

    const flooredLot = candidate("evt_floored", 1_222_222);

    expect(matchStatementLag(inputsFor([flooredLot], 1_234_567))).toEqual({
      explainedSats: 1_222_222,
      candidateLots: [flooredLot],
    });

    const roundedLot = candidate("evt_rounded", 1_222_221);

    expect(matchStatementLag(inputsFor([roundedLot], 1_234_567))).toBeNull();
  });

  it("excludes receipts before the statement period end, after the check, with known basis, or from a non-wallet source", () => {
    const excluded = [
      candidate("evt_before", 500_000, { acquiredAt: PERIOD_END - 1 }),
      candidate("evt_at_period_end", 500_000, { acquiredAt: PERIOD_END }),
      candidate("evt_after_check", 500_000, { acquiredAt: CHECKED_AT + 1 }),
      candidate("evt_recorded", 500_000, {
        basisMinor: 5_000,
        basisProvenance: "recorded",
      }),
      candidate("evt_user", 500_000, {
        basisMinor: 5_000,
        basisProvenance: "user",
      }),
      candidate("evt_paired", 500_000, {
        basisMinor: 5_000,
        basisProvenance: "paired",
      }),
      candidate("evt_exchange", 500_000, { sourceId: "exchange_src" }),
      candidate("evt_no_source", 500_000, { sourceId: null }),
    ];

    for (const lot of excluded) {
      expect(matchStatementLag(inputsFor([lot], 500_000))).toBeNull();
    }
  });

  it("admits a lot received exactly at the check instant", () => {
    const lot = candidate("evt_at_check", 500_000, {
      acquiredAt: CHECKED_AT,
    });

    expect(matchStatementLag(inputsFor([lot], 500_000))).toEqual({
      explainedSats: 500_000,
      candidateLots: [lot],
    });
  });

  it("contributes a partially consumed lot at its remaining sats", () => {
    const lot = candidate("evt_partial", 400_000, { sats: 1_000_000 });

    expect(matchStatementLag(inputsFor([lot], 405_000))).toEqual({
      explainedSats: 400_000,
      candidateLots: [lot],
    });
  });

  it("refuses an overshooting subset while admitting an explaining one", () => {
    const overshooting = candidate("evt_overshoot", 600_000);
    const explaining = candidate("evt_explaining", 495_000);

    expect(
      matchStatementLag(inputsFor([overshooting, explaining], 500_000)),
    ).toEqual({
      explainedSats: 495_000,
      candidateLots: [explaining],
    });

    expect(matchStatementLag(inputsFor([overshooting], 500_000))).toBeNull();
  });

  it("returns none for a non-positive difference and never for the empty subset", () => {
    const lot = candidate("evt_positive", 500_000);

    expect(matchStatementLag(inputsFor([lot], 0))).toBeNull();
    expect(matchStatementLag(inputsFor([lot], -100_000))).toBeNull();
    expect(matchStatementLag(inputsFor([], 5_000))).toBeNull();

    const smallLot = candidate("evt_small", 5_000);

    expect(matchStatementLag(inputsFor([smallLot], 5_000))).toEqual({
      explainedSats: 5_000,
      candidateLots: [smallLot],
    });
  });

  it("returns none when there is no statement period end", () => {
    const lot = candidate("evt_no_period", 500_000);

    expect(
      matchStatementLag(inputsFor([lot], 500_000, { latestPeriodEnd: null })),
    ).toBeNull();
  });
});
