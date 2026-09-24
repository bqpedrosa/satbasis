import { describe, expect, it } from "vitest";
import {
  DEFAULT_CURRENCY,
  formatBtc,
  formatFiat,
  formatPercent,
  formatSats,
  formatSignedDelta,
  fromMinorUnits,
  toMinorUnits,
} from "./formatters";

const LOCALE = "en-US";

describe("formatFiat", () => {
  it("formats minor units as grouped fiat in the default currency", () => {
    expect(formatFiat(123_456, DEFAULT_CURRENCY, LOCALE)).toBe("$1,234.56");
  });

  it("uses the currency's own minor unit when none is given", () => {
    expect(formatFiat(123_456, "JPY", LOCALE)).toBe("¥123,456");
  });

  it("honours an explicit minor unit override", () => {
    expect(formatFiat(123_456, "USD", LOCALE, { minorUnit: 0 })).toBe(
      "$123,456",
    );
  });

  it("accepts bigint minor units", () => {
    expect(formatFiat(BigInt(123_456), "USD", LOCALE)).toBe("$1,234.56");
  });

  it("renders negative amounts", () => {
    expect(formatFiat(-123_456, "USD", LOCALE)).toBe("-$1,234.56");
  });
});

describe("formatSats", () => {
  it("formats satoshis as grouped integers", () => {
    expect(formatSats(1_234_567, LOCALE)).toBe("1,234,567");
  });

  it("accepts bigint satoshis", () => {
    expect(formatSats(BigInt(1_234_567), LOCALE)).toBe("1,234,567");
  });
});

describe("formatBtc", () => {
  it("formats satoshis as BTC with exactly eight decimals", () => {
    expect(formatBtc(12_345_678, LOCALE)).toBe("0.12345678");
  });

  it("formats whole bitcoin with eight decimals", () => {
    expect(formatBtc(100_000_000, LOCALE)).toBe("1.00000000");
  });
});

describe("formatPercent", () => {
  it("formats a ratio as a percentage", () => {
    expect(formatPercent(0.1234, LOCALE)).toBe("12.34%");
  });
});

describe("formatSignedDelta", () => {
  it("signs gains and losses as percentages", () => {
    expect(formatSignedDelta(0.1234, LOCALE, { unit: "percent" })).toBe(
      "+12.34%",
    );
    expect(formatSignedDelta(-0.0123, LOCALE, { unit: "percent" })).toBe(
      "-1.23%",
    );
  });

  it("leaves zero unsigned", () => {
    expect(formatSignedDelta(0, LOCALE, { unit: "percent" })).toBe("0.00%");
  });

  it("signs fiat deltas and requires the currency", () => {
    expect(
      formatSignedDelta(123_456, LOCALE, { unit: "fiat", currency: "USD" }),
    ).toBe("+$1,234.56");
    expect(
      formatSignedDelta(-123_456, LOCALE, {
        unit: "fiat",
        currency: "USD",
        minorUnit: 2,
      }),
    ).toBe("-$1,234.56");
  });
});

describe("minor unit conversion", () => {
  it("round-trips major and minor units", () => {
    expect(fromMinorUnits(123_456, 2)).toBe(1234.56);
    expect(toMinorUnits(1234.56, 2)).toBe(123_456);
  });

  it("handles zero-decimal currencies", () => {
    expect(fromMinorUnits(123_456, 0)).toBe(123_456);
    expect(toMinorUnits(123_456, 0)).toBe(123_456);
  });
});
