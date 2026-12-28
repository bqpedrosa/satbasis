import "fake-indexeddb/auto";
import type { PricePoint, Source } from "@satbasis/core";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "./client";
import {
  clearPriceSeries,
  isPriceCacheFresh,
  PRICE_CACHE_STALE_MS,
  readPriceSeries,
  type StoredPriceSeries,
  savePriceSeries,
} from "./index";

const FETCHED_AT = 1_764_633_600_000;

const makePoint = (timestamp: number, price: number): PricePoint => ({
  timestamp,
  price,
});

const makeRow = (
  overrides: Partial<StoredPriceSeries> = {},
): StoredPriceSeries => ({
  currency: "USD",
  points: [
    makePoint(FETCHED_AT - 86_400_000, 90_000),
    makePoint(FETCHED_AT, 91_000),
  ],
  fetchedAt: FETCHED_AT,
  spotTimestamp: FETCHED_AT,
  ...overrides,
});

const makeSource = (): Source => ({
  id: "src_strike",
  createdAt: 100,
  updatedAt: 100,
  kind: "strike",
  label: "Strike",
  status: "active",
  lastSyncedAt: 100,
  lastError: null,
});

beforeEach(async () => {
  await db.open();
  await clearPriceSeries();
});

describe("price series storage", () => {
  it("C1 — keeps one row per currency and never serves another currency's row", async () => {
    const usd = makeRow();
    const eur = makeRow({ currency: "EUR", spotTimestamp: null });

    await savePriceSeries(usd);
    await savePriceSeries(eur);

    expect(await readPriceSeries("USD")).toEqual(usd);
    expect(await readPriceSeries("EUR")).toEqual(eur);
    expect(await db.prices.count()).toBe(2);
  });

  it("C1 — reads null for a currency the cache never stored", async () => {
    expect(await readPriceSeries("EUR")).toBeNull();
  });

  it("C1 — a second save replaces all four fields rather than merging them", async () => {
    await savePriceSeries(
      makeRow({
        points: [makePoint(FETCHED_AT, 91_000)],
        spotTimestamp: FETCHED_AT,
      }),
    );

    const replaced = makeRow({
      points: [makePoint(FETCHED_AT + 1, 80_000)],
      fetchedAt: FETCHED_AT + 1,
      spotTimestamp: null,
    });
    await savePriceSeries(replaced);

    expect(await readPriceSeries("USD")).toEqual(replaced);
    expect(await db.prices.count()).toBe(1);
  });

  it("C2 — stores the relay's points whole and in the order the response carried", async () => {
    const points = [
      makePoint(FETCHED_AT - 2_000, 88_000),
      makePoint(FETCHED_AT - 1_000, 89_000),
      makePoint(FETCHED_AT, 90_000),
    ];

    await savePriceSeries(makeRow({ points }));

    expect((await readPriceSeries("USD"))?.points).toEqual(points);
  });

  it("C6 — stores a series with no spot head and reads it without inventing one", async () => {
    const row = makeRow({ spotTimestamp: null });

    await savePriceSeries(row);

    const stored = await readPriceSeries("USD");

    expect(stored?.spotTimestamp).toBeNull();
    expect(stored?.points).toEqual(row.points);
  });

  it("C14 — clearing the cache leaves the other stores' rows and keeps the clear after a reopen", async () => {
    await db.sources.put(makeSource());
    await savePriceSeries(makeRow());

    await clearPriceSeries();

    expect(await readPriceSeries("USD")).toBeNull();
    expect(await db.sources.get("src_strike")).toEqual(makeSource());

    db.close();
    await db.open();

    expect(await readPriceSeries("USD")).toBeNull();
    expect(await db.sources.get("src_strike")).toEqual(makeSource());
  });
});

describe("price cache freshness", () => {
  it("C11 — a stamp inside the window is fresh and one at the window is not", async () => {
    const row = makeRow({ fetchedAt: FETCHED_AT });

    expect(isPriceCacheFresh(row, FETCHED_AT)).toBe(true);
    expect(isPriceCacheFresh(row, FETCHED_AT + PRICE_CACHE_STALE_MS - 1)).toBe(
      true,
    );
    expect(isPriceCacheFresh(row, FETCHED_AT + PRICE_CACHE_STALE_MS)).toBe(
      false,
    );
    expect(isPriceCacheFresh(row, FETCHED_AT + PRICE_CACHE_STALE_MS * 2)).toBe(
      false,
    );
  });

  it("C12 — a stamp in the future, from a device clock that moved back, is stale", async () => {
    const row = makeRow({ fetchedAt: FETCHED_AT });

    expect(isPriceCacheFresh(row, FETCHED_AT - 1)).toBe(false);
    expect(isPriceCacheFresh(row, FETCHED_AT - PRICE_CACHE_STALE_MS)).toBe(
      false,
    );
  });
});
