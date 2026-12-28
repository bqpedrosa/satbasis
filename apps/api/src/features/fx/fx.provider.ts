import type { Currency, FxPoint, FxSeries } from "@satbasis/core";
import { z } from "zod";

export const fxProviderSchema = z.object({
  rates: z.record(z.string(), z.record(z.string(), z.unknown())),
});

export type FxProviderResponse = z.infer<typeof fxProviderSchema>;

export type FxRange = {
  startTimestamp: number;
  endTimestamp: number | null;
};

const toFxPoint = (
  date: string,
  rates: Record<string, unknown>,
  quoteCurrency: Currency,
  range: FxRange,
): FxPoint | null => {
  const timestamp = Date.parse(date);

  if (!Number.isFinite(timestamp)) {
    return null;
  }

  if (
    timestamp < range.startTimestamp ||
    (range.endTimestamp !== null && timestamp > range.endTimestamp)
  ) {
    return null;
  }

  const rate = rates[quoteCurrency];

  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
    return null;
  }

  return { timestamp, rate };
};

export const toFxSeries = (
  response: FxProviderResponse,
  baseCurrency: Currency,
  quoteCurrency: Currency,
  range: FxRange,
): FxSeries => ({
  baseCurrency,
  quoteCurrency,
  points: Object.entries(response.rates)
    .map(([date, rates]) => toFxPoint(date, rates, quoteCurrency, range))
    .filter((point): point is FxPoint => point !== null)
    .sort((a, b) => a.timestamp - b.timestamp),
});
