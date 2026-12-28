import "client-only";
import type { Currency } from "@satbasis/core";
import { db, type StoredPriceSeries } from "./client";

export const PRICE_CACHE_STALE_MS = 60_000;

export const isPriceCacheFresh = (
  row: StoredPriceSeries,
  now: number,
): boolean =>
  now >= row.fetchedAt && now - row.fetchedAt < PRICE_CACHE_STALE_MS;

export const readPriceSeries = async (
  currency: Currency,
): Promise<StoredPriceSeries | null> => (await db.prices.get(currency)) ?? null;

export const savePriceSeries = async (
  row: StoredPriceSeries,
): Promise<void> => {
  await db.prices.put(row);
};

export const clearPriceSeries = async (): Promise<void> => {
  await db.prices.clear();
};
