import { describe, expect, it } from "vitest";
import {
  convertMinorByFx,
  MINOR_UNIT_BY_CURRENCY,
  rateMinorOf,
  SATS_PER_BITCOIN,
  valueMinorOf,
} from "./money";

describe("the display currency's minor unit", () => {
  it("is two decimal places for every supported currency", () => {
    expect(MINOR_UNIT_BY_CURRENCY).toEqual({ EUR: 2, USD: 2 });
  });
});

describe("rateMinorOf", () => {
  it("quantises a major-unit price to a minor-unit rate per bitcoin", () => {
    expect(rateMinorOf(30_000, "USD")).toBe(3_000_000);
    expect(rateMinorOf(30_000, "EUR")).toBe(3_000_000);
  });

  it("rounds the rate once, to the nearest minor unit", () => {
    expect(rateMinorOf(0.125, "USD")).toBe(13);
    expect(rateMinorOf(0.124, "USD")).toBe(12);
  });
});

describe("convertMinorByFx", () => {
  it("floors a positive amount converted at EUR/USD 1.10", () => {
    expect(convertMinorByFx(11_001, 1_000_000, 1_100_000)).toBe(10_000);
    expect(convertMinorByFx(1_100_000, 1_000_000, 1_100_000)).toBe(1_000_000);
    expect(convertMinorByFx(0, 1_000_000, 1_100_000)).toBe(0);
  });

  it("floors a negative amount rather than truncating toward zero", () => {
    expect(convertMinorByFx(-600_001, 1_000_000, 1_200_000)).toBe(-500_001);
    expect(convertMinorByFx(-600_000, 1_000_000, 1_200_000)).toBe(-500_000);
    expect(convertMinorByFx(-1, 1_000_000, 1_200_000)).toBe(-1);
  });

  it("applies a direct rate to a EUR amount", () => {
    expect(convertMinorByFx(10_000, 1_100_000, 1_000_000)).toBe(11_000);
  });
});

describe("valueMinorOf", () => {
  it("divides a sats quantity by the sats in a bitcoin", () => {
    expect(SATS_PER_BITCOIN).toBe(100_000_000);
    expect(valueMinorOf(100_000_000, 3_000_000)).toBe(3_000_000);
    expect(valueMinorOf(50_000_000, 3_000_000)).toBe(1_500_000);
  });

  it("floors rather than rounding a fractional minor unit", () => {
    expect(valueMinorOf(1, 149_999_999)).toBe(1);
    expect(valueMinorOf(1, 150_000_000)).toBe(1);
    expect(valueMinorOf(1, 199_999_999)).toBe(1);
    expect(valueMinorOf(1, 200_000_000)).toBe(2);
  });

  it("evaluates the product exactly beyond the double range", () => {
    expect(valueMinorOf(100_000_001, 99_999_999)).toBe(99_999_999);
    expect(Number.isSafeInteger(valueMinorOf(100_000_001, 99_999_999))).toBe(
      true,
    );
  });

  it("returns an integer for every figure it computes", () => {
    for (const sats of [0, 1, 12_345, 99_999_999, 2_100_000_000_000_000]) {
      for (const rateMinor of [0, 1, 3_000_000, 99_999_999]) {
        const value = valueMinorOf(sats, rateMinor);

        expect(Number.isInteger(value)).toBe(true);
        expect(Number.isSafeInteger(value)).toBe(true);
      }
    }
  });
});
