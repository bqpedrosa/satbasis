import type { PriceSeries } from "@satbasis/core";
import { describe, expect, it } from "vitest";
import {
  appendCurrentPrice,
  historicalPriceProviderSchema,
  spotPriceProviderSchema,
  toPriceSeries,
} from "./price.provider";

type ProviderPoint = { time: number } & Record<string, number>;

const response = (prices: ProviderPoint[]) => ({ prices });

describe("toPriceSeries", () => {
  it("maps provider seconds to milliseconds and sorts ascending", () => {
    const series = toPriceSeries(
      response([
        { time: 3, USD: 300 },
        { time: 1, USD: 100 },
        { time: 2, USD: 200 },
      ]),
      "USD",
    );

    expect(series.currency).toBe("USD");
    expect(series.points.map((point) => point.timestamp)).toEqual([
      1000, 2000, 3000,
    ]);
  });

  it("selects the requested currency from each point", () => {
    const series = toPriceSeries(
      response([{ time: 1, USD: 100, EUR: 90 }]),
      "EUR",
    );

    expect(series.points).toEqual([{ timestamp: 1000, price: 90 }]);
  });

  it("drops missing-data sentinels for the requested currency", () => {
    const series = toPriceSeries(
      response([
        { time: 1, EUR: -1, USD: 100 },
        { time: 2, EUR: 90, USD: 110 },
      ]),
      "EUR",
    );

    expect(series.points).toEqual([{ timestamp: 2000, price: 90 }]);
  });

  it("drops points that do not carry the requested currency", () => {
    const series = toPriceSeries(
      response([
        { time: 1, USD: 100 },
        { time: 2, EUR: 90 },
      ]),
      "EUR",
    );

    expect(series.points).toEqual([{ timestamp: 2000, price: 90 }]);
  });

  it("drops points whose only price is invalid", () => {
    const series = toPriceSeries(response([{ time: 1, USD: -5 }]), "USD");

    expect(series.points).toEqual([]);
  });
});

describe("appendCurrentPrice", () => {
  const series: PriceSeries = {
    currency: "USD",
    points: [{ timestamp: 2000, price: 200 }],
  };

  it("appends a newer current price and reports its timestamp as the spot", () => {
    const result = appendCurrentPrice(series, { time: 3, USD: 300, EUR: 270 });

    expect(result.series.points.map((point) => point.timestamp)).toEqual([
      2000, 3000,
    ]);
    expect(result.series.points.at(-1)?.price).toBe(300);
    expect(result.spotTimestamp).toBe(3000);
  });

  it("keeps the series and reports no spot when the current price is not newer", () => {
    const same = appendCurrentPrice(series, { time: 2, USD: 200 });
    const older = appendCurrentPrice(series, { time: 1, USD: 100 });

    expect(same.series.points).toHaveLength(1);
    expect(same.spotTimestamp).toBeNull();
    expect(older.series.points).toHaveLength(1);
    expect(older.spotTimestamp).toBeNull();
  });

  it("keeps the series and reports no spot without a current price", () => {
    const result = appendCurrentPrice(series, null);

    expect(result.series.points).toHaveLength(1);
    expect(result.spotTimestamp).toBeNull();
  });

  it("ignores a current price with no usable value", () => {
    const result = appendCurrentPrice(series, { time: 3, USD: -1 });

    expect(result.series.points).toHaveLength(1);
    expect(result.spotTimestamp).toBeNull();
  });

  it("ignores a current price missing the series currency", () => {
    const result = appendCurrentPrice(series, { time: 3, EUR: 300 });

    expect(result.series.points).toHaveLength(1);
    expect(result.spotTimestamp).toBeNull();
  });

  it("appends to an empty series and reports the spot", () => {
    const empty: PriceSeries = { currency: "USD", points: [] };
    const result = appendCurrentPrice(empty, { time: 3, USD: 300 });

    expect(result.series.points).toHaveLength(1);
    expect(result.spotTimestamp).toBe(3000);
  });
});

describe("provider schemas", () => {
  it("accepts a historical payload and rejects a malformed one", () => {
    expect(
      historicalPriceProviderSchema.safeParse({
        prices: [{ time: 1, USD: 100 }],
      }).success,
    ).toBe(true);
    expect(
      historicalPriceProviderSchema.safeParse({ prices: [{ time: "1" }] })
        .success,
    ).toBe(false);
  });

  it("accepts a spot payload and rejects a malformed one", () => {
    expect(
      spotPriceProviderSchema.safeParse({ time: 1, USD: 100 }).success,
    ).toBe(true);
    expect(spotPriceProviderSchema.safeParse({ time: "1" }).success).toBe(
      false,
    );
  });
});
