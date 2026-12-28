import {
  type Currency,
  isUsablePrice,
  type PricePoint,
  type PriceSeries,
} from "@satbasis/core";
import { z } from "zod";

const MILLISECONDS_PER_SECOND = 1000;

type ProviderPoint = { time: number } & Record<string, number>;

export const historicalPriceProviderSchema = z.object({
  prices: z.array(z.object({ time: z.number() }).catchall(z.number())),
});

export type HistoricalPriceProviderResponse = z.infer<
  typeof historicalPriceProviderSchema
>;

export const spotPriceProviderSchema = z
  .object({ time: z.number() })
  .catchall(z.number());

export type SpotPriceProviderResponse = z.infer<typeof spotPriceProviderSchema>;

const toPricePoint = (
  point: ProviderPoint,
  currency: Currency,
): PricePoint | null => {
  const price = point[currency];

  if (!isUsablePrice(price)) {
    return null;
  }

  return { timestamp: point.time * MILLISECONDS_PER_SECOND, price };
};

export const toPriceSeries = (
  response: HistoricalPriceProviderResponse,
  currency: Currency,
): PriceSeries => ({
  currency,
  points: response.prices
    .map((point) => toPricePoint(point, currency))
    .filter((point): point is PricePoint => point !== null)
    .sort((a, b) => a.timestamp - b.timestamp),
});

export type AppendedPriceSeries = {
  series: PriceSeries;
  spotTimestamp: number | null;
};

export const appendCurrentPrice = (
  series: PriceSeries,
  spot: SpotPriceProviderResponse | null,
): AppendedPriceSeries => {
  if (spot === null) {
    return { series, spotTimestamp: null };
  }

  const point = toPricePoint(spot, series.currency);

  if (point === null) {
    return { series, spotTimestamp: null };
  }

  const head = series.points.at(-1);

  if (head !== undefined && point.timestamp <= head.timestamp) {
    return { series, spotTimestamp: null };
  }

  return {
    series: { ...series, points: [...series.points, point] },
    spotTimestamp: point.timestamp,
  };
};
