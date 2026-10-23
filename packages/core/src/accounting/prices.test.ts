import { describe, expect, it } from "vitest";
import type { PricePoint, PriceSeries } from "../contract";
import { referenceTime, usablePrices } from "./prices";

const DAY_MS = 86_400_000;
const T0 = 1_700_000_000_000;

const makePoint = (timestamp: number, price: number): PricePoint => ({
  timestamp,
  price,
});

const makeSeries = (points: PricePoint[]): PriceSeries => ({
  currency: "USD",
  points,
});

describe("usablePrices", () => {
  it("keeps usable points and orders them by timestamp", () => {
    const points = [
      makePoint(T0 + 2 * DAY_MS, 30_000),
      makePoint(T0, 20_000),
      makePoint(T0 + DAY_MS, 25_000),
    ];

    expect(usablePrices(points)).toEqual([
      makePoint(T0, 20_000),
      makePoint(T0 + DAY_MS, 25_000),
      makePoint(T0 + 2 * DAY_MS, 30_000),
    ]);
  });

  it("skips zero, negative and non-finite prices", () => {
    const points = [
      makePoint(T0, 0),
      makePoint(T0 + DAY_MS, -1),
      makePoint(T0 + 2 * DAY_MS, Number.NaN),
      makePoint(T0 + 3 * DAY_MS, Number.POSITIVE_INFINITY),
      makePoint(T0 + 4 * DAY_MS, Number.NEGATIVE_INFINITY),
      makePoint(T0 + 5 * DAY_MS, 30_000),
    ];

    expect(usablePrices(points)).toEqual([makePoint(T0 + 5 * DAY_MS, 30_000)]);
  });

  it("keeps every point at a repeated timestamp", () => {
    const points = [makePoint(T0, 20_000), makePoint(T0, 21_000)];

    expect(usablePrices(points)).toEqual(points);
  });

  it("does not mutate the input", () => {
    const points = [makePoint(T0 + DAY_MS, 30_000), makePoint(T0, 20_000)];

    usablePrices(points);

    expect(points).toEqual([
      makePoint(T0 + DAY_MS, 30_000),
      makePoint(T0, 20_000),
    ]);
  });
});

describe("referenceTime", () => {
  it("is the head price point's timestamp, not the caller's clock", () => {
    const prices = makeSeries([
      makePoint(T0, 20_000),
      makePoint(T0 + DAY_MS, 25_000),
    ]);

    expect(referenceTime(prices, T0 + 30 * DAY_MS)).toEqual({
      timestamp: T0 + DAY_MS,
      ageMs: 29 * DAY_MS,
    });
  });

  it("skips unusable points when it reads the head", () => {
    const prices = makeSeries([
      makePoint(T0, 20_000),
      makePoint(T0 + DAY_MS, 0),
    ]);

    expect(referenceTime(prices, T0 + 2 * DAY_MS)).toEqual({
      timestamp: T0,
      ageMs: 2 * DAY_MS,
    });
  });

  it("clamps the age to zero when the head lies in the future", () => {
    const prices = makeSeries([makePoint(T0, 20_000)]);

    expect(referenceTime(prices, T0 - DAY_MS)).toEqual({
      timestamp: T0,
      ageMs: 0,
    });
  });

  it("returns no reference when no usable point exists", () => {
    expect(referenceTime(makeSeries([]), T0)).toBeNull();
    expect(
      referenceTime(
        makeSeries([makePoint(T0, 0), makePoint(T0 + DAY_MS, -2)]),
        T0 + 2 * DAY_MS,
      ),
    ).toBeNull();
  });
});
