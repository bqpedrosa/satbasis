import type { PriceSeries } from "../contract";

export const makePrices = (
  points: readonly [number, number][],
  currency: PriceSeries["currency"] = "USD",
): PriceSeries => ({
  currency,
  points: points.map(([timestamp, price]) => ({ timestamp, price })),
});
