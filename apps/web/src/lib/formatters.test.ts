import { describe, expect, it, vi } from "vitest";
import {
  formatAge,
  formatBtc,
  formatDate,
  formatFiat,
  formatFxRate,
  formatList,
  formatMultiple,
  formatPercent,
  formatSats,
  formatSignedDelta,
  fromMinorUnits,
  toMinorUnits,
} from "./formatters";

const LOCALE = "en-US";

describe("formatFiat", () => {
  it("formats minor units as grouped fiat in the default currency", () => {
    expect(formatFiat(123_456, "USD", LOCALE, { scale: "minor" })).toBe(
      "$1,234.56",
    );
  });

  it("uses the currency's own minor unit when none is given", () => {
    expect(formatFiat(123_456, "JPY", LOCALE, { scale: "minor" })).toBe(
      "¥123,456",
    );
  });

  it("falls back to two minor units when the currency is unreadable", () => {
    const Original = Intl.NumberFormat;
    let calls = 0;
    const spy = vi.spyOn(Intl, "NumberFormat").mockImplementation(function (
      locale?: string | string[],
      options?: Intl.NumberFormatOptions,
    ) {
      calls += 1;

      if (calls === 1) {
        throw new RangeError("unreadable currency");
      }

      return new Original(locale, options);
    } as unknown as typeof Intl.NumberFormat);

    try {
      expect(formatFiat(123_456, "USD", LOCALE, { scale: "minor" })).toBe(
        "$1,234.56",
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("honours an explicit minor unit override", () => {
    expect(
      formatFiat(123_456, "USD", LOCALE, { scale: "minor", minorUnit: 0 }),
    ).toBe("$123,456");
  });

  it("accepts bigint minor units", () => {
    expect(formatFiat(BigInt(123_456), "USD", LOCALE, { scale: "minor" })).toBe(
      "$1,234.56",
    );
  });

  it("renders negative amounts", () => {
    expect(formatFiat(-123_456, "USD", LOCALE, { scale: "minor" })).toBe(
      "-$1,234.56",
    );
  });

  it("formats major-unit values directly", () => {
    expect(formatFiat(61_500, "USD", LOCALE, { scale: "major" })).toBe(
      "$61,500.00",
    );
  });

  it("formats major-unit values in zero-decimal currencies", () => {
    expect(formatFiat(9_400_000, "JPY", LOCALE, { scale: "major" })).toBe(
      "¥9,400,000",
    );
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

describe("formatMultiple", () => {
  it("formats a growth multiple", () => {
    expect(formatMultiple(972_320, LOCALE)).toBe("972,320");
    expect(formatMultiple(1.0246, LOCALE)).toBe("1.02");
  });
});

describe("formatFxRate", () => {
  it("formats an FX rate to at most six fraction digits", () => {
    expect(formatFxRate(1.1, LOCALE)).toBe("1.1");
    expect(formatFxRate(1.23456789, LOCALE)).toBe("1.234568");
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
      formatSignedDelta(123_456, LOCALE, {
        unit: "fiat",
        currency: "USD",
        scale: "minor",
      }),
    ).toBe("+$1,234.56");
    expect(
      formatSignedDelta(-123_456, LOCALE, {
        unit: "fiat",
        currency: "USD",
        minorUnit: 2,
        scale: "minor",
      }),
    ).toBe("-$1,234.56");
  });

  it("signs major-unit fiat deltas", () => {
    expect(
      formatSignedDelta(750, LOCALE, {
        unit: "fiat",
        currency: "USD",
        scale: "major",
      }),
    ).toBe("+$750.00");
  });
});

describe("formatDate", () => {
  it("formats a timestamp with the given options", () => {
    expect(
      formatDate(Date.UTC(2024, 0, 15), LOCALE, { dateStyle: "medium" }),
    ).toBe("Jan 15, 2024");
  });
});

describe("formatAge", () => {
  const MINUTE_MS = 60_000;
  const HOUR_MS = 3_600_000;
  const DAY_MS = 86_400_000;

  it("states minutes under an hour", () => {
    expect(formatAge(5 * MINUTE_MS, LOCALE)).toBe("5 minutes ago");
    expect(formatAge(59 * MINUTE_MS, LOCALE)).toBe("59 minutes ago");
  });

  it("states hours under a day", () => {
    expect(formatAge(HOUR_MS, LOCALE)).toBe("1 hour ago");
    expect(formatAge(2 * HOUR_MS, LOCALE)).toBe("2 hours ago");
    expect(formatAge(23 * HOUR_MS, LOCALE)).toBe("23 hours ago");
  });

  it("states days from a day onwards", () => {
    expect(formatAge(DAY_MS, LOCALE)).toBe("1 day ago");
    expect(formatAge(7 * DAY_MS, LOCALE)).toBe("7 days ago");
  });

  it("states a zero age as zero minutes rather than a relative label", () => {
    expect(formatAge(0, LOCALE)).toBe("0 minutes ago");
  });
});

describe("formatList", () => {
  it("names a single value without a conjunction", () => {
    expect(formatList(["EUR"], LOCALE)).toBe("EUR");
  });

  it("joins several values with the locale's conjunction", () => {
    expect(formatList(["EUR", "USD"], LOCALE)).toBe("EUR and USD");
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
