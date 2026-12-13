import { describe, expect, it } from "vitest";
import type { FxSeries } from "../contract";
import {
  fxFactorForRate,
  fxPointAtOrBefore,
  headFxPoint,
  usableFxPoints,
} from "./fx";
import { convertMinorByFx } from "./money";

const DAY_MS = 86_400_000;
const FRIDAY = Date.UTC(2024, 0, 5);
const SATURDAY = FRIDAY + DAY_MS;
const MONDAY = FRIDAY + 3 * DAY_MS;

const eurUsd: FxSeries = {
  baseCurrency: "EUR",
  quoteCurrency: "USD",
  points: [
    { timestamp: FRIDAY, rate: 1.1 },
    { timestamp: MONDAY, rate: 1.2 },
  ],
};

describe("usableFxPoints", () => {
  it("skips non-finite and non-positive rates and sorts by timestamp", () => {
    expect(
      usableFxPoints([
        { timestamp: MONDAY, rate: 1.2 },
        { timestamp: FRIDAY, rate: 0 },
        { timestamp: SATURDAY, rate: Number.NaN },
        { timestamp: SATURDAY + 1, rate: -1 },
        { timestamp: SATURDAY + 2, rate: Number.POSITIVE_INFINITY },
        { timestamp: FRIDAY, rate: 1.1 },
      ]),
    ).toEqual([
      { timestamp: FRIDAY, rate: 1.1 },
      { timestamp: MONDAY, rate: 1.2 },
    ]);
  });
});

describe("fxPointAtOrBefore", () => {
  it("resolves a Saturday acquisition to Friday's published rate", () => {
    const points = usableFxPoints(eurUsd.points);

    expect(fxPointAtOrBefore(points, SATURDAY)).toEqual({
      timestamp: FRIDAY,
      rate: 1.1,
    });
    expect(fxPointAtOrBefore(points, MONDAY)).toEqual({
      timestamp: MONDAY,
      rate: 1.2,
    });
  });

  it("never uses a later point when only later points exist", () => {
    const points = usableFxPoints(eurUsd.points);

    expect(fxPointAtOrBefore(points, FRIDAY - 1)).toBeNull();
  });

  it("takes the last point at a repeated timestamp", () => {
    const points = usableFxPoints([
      { timestamp: FRIDAY, rate: 1.1 },
      { timestamp: FRIDAY, rate: 1.15 },
    ]);

    expect(fxPointAtOrBefore(points, FRIDAY)?.rate).toBe(1.15);
  });
});

describe("headFxPoint", () => {
  it("is the latest usable point", () => {
    expect(headFxPoint(usableFxPoints(eurUsd.points))).toEqual({
      timestamp: MONDAY,
      rate: 1.2,
    });
    expect(headFxPoint([])).toBeNull();
  });
});

describe("fxFactorForRate", () => {
  it("converts a USD basis at EUR/USD 1.10 to the hand-computed EUR amount", () => {
    const factor = fxFactorForRate(1.1, eurUsd, "USD", "EUR");

    expect(factor).not.toBeNull();
    expect(
      factor === null
        ? null
        : convertMinorByFx(1_100_000, factor.numerator, factor.denominator),
    ).toBe(1_000_000);
    expect(
      factor === null
        ? null
        : convertMinorByFx(11_000, factor.numerator, factor.denominator),
    ).toBe(10_000);
  });

  it("agrees between the direct and inverse pair on the same numbers", () => {
    const inverse = fxFactorForRate(1.1, eurUsd, "USD", "EUR");
    const direct = fxFactorForRate(1.1, eurUsd, "EUR", "USD");

    expect(inverse).not.toBeNull();
    expect(direct).not.toBeNull();

    if (inverse !== null && direct !== null) {
      expect(
        convertMinorByFx(11_000, inverse.numerator, inverse.denominator),
      ).toBe(10_000);
      expect(
        convertMinorByFx(10_000, direct.numerator, direct.denominator),
      ).toBe(11_000);
    }
  });

  it("quantises the rate once", () => {
    expect(fxFactorForRate(1.23456789, eurUsd, "EUR", "USD")).toEqual({
      numerator: 1_234_568,
      denominator: 1_000_000,
    });
  });

  it("needs no rate for the display currency itself", () => {
    expect(fxFactorForRate(1.1, eurUsd, "EUR", "EUR")).toEqual({
      numerator: 1,
      denominator: 1,
    });
  });

  it("has no factor for a currency outside the pair", () => {
    expect(fxFactorForRate(1.1, eurUsd, "GBP", "EUR")).toBeNull();
    expect(fxFactorForRate(1.1, eurUsd, "EUR", "GBP" as never)).toBeNull();
  });
});
