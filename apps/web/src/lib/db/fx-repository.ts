import "client-only";
import type { Currency, FxSeries } from "@satbasis/core";
import { db, type StoredFxSeries } from "./client";

export const FX_CACHE_STALE_MS = 86_400_000;

export const isFxCacheFresh = (row: StoredFxSeries, now: number): boolean =>
  now >= row.fetchedAt && now - row.fetchedAt < FX_CACHE_STALE_MS;

export const readFxSeries = async (
  baseCurrency: Currency,
  quoteCurrency: Currency,
): Promise<StoredFxSeries | null> => {
  const row = await db["fx-series"].get([baseCurrency, quoteCurrency]);

  if (row === undefined || row.points.length === 0) {
    return null;
  }

  return row;
};

const mergeFxSeries = (
  stored: StoredFxSeries | null,
  series: FxSeries,
  fetchedAt: number,
): StoredFxSeries => {
  const seen = new Set<number>();
  const points = [...(stored?.points ?? [])];

  for (const point of stored?.points ?? []) {
    seen.add(point.timestamp);
  }

  for (const point of series.points) {
    if (seen.has(point.timestamp)) {
      continue;
    }

    seen.add(point.timestamp);
    points.push(point);
  }

  points.sort((left, right) => left.timestamp - right.timestamp);

  return {
    baseCurrency: series.baseCurrency,
    quoteCurrency: series.quoteCurrency,
    points,
    fetchedAt,
  };
};

export const appendFxSeries = async (
  series: FxSeries,
  fetchedAt: number,
): Promise<StoredFxSeries> => {
  const stored = await db["fx-series"].get([
    series.baseCurrency,
    series.quoteCurrency,
  ]);
  const row = mergeFxSeries(stored ?? null, series, fetchedAt);

  await db["fx-series"].put(row).catch(() => undefined);

  return row;
};

export const clearFxSeries = async (): Promise<void> => {
  await db["fx-series"].clear();
};
