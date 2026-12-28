import "fake-indexeddb/auto";
import type { FxSeries, Source } from "@satbasis/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./client";
import {
  appendFxSeries,
  clearFxSeries,
  FX_CACHE_STALE_MS,
  isFxCacheFresh,
  readFxSeries,
} from "./index";

const FETCHED_AT = 1_764_633_600_000;
const DAY_MS = 86_400_000;

const makeSeries = (overrides: Partial<FxSeries> = {}): FxSeries => ({
  baseCurrency: "EUR",
  quoteCurrency: "USD",
  points: [
    { timestamp: FETCHED_AT - DAY_MS, rate: 1.1 },
    { timestamp: FETCHED_AT, rate: 1.2 },
  ],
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
  await clearFxSeries();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("fx series storage", () => {
  it("C6 — keeps one row per pair and never serves another pair's row", async () => {
    const eurUsd = makeSeries();
    const usdEur = makeSeries({
      baseCurrency: "USD",
      quoteCurrency: "EUR",
      points: [{ timestamp: FETCHED_AT, rate: 0.8333 }],
    });

    await appendFxSeries(eurUsd, FETCHED_AT);
    await appendFxSeries(usdEur, FETCHED_AT + 1_000);

    expect(await readFxSeries("EUR", "USD")).toEqual({
      ...eurUsd,
      fetchedAt: FETCHED_AT,
    });
    expect(await readFxSeries("USD", "EUR")).toEqual({
      ...usdEur,
      fetchedAt: FETCHED_AT + 1_000,
    });
    expect(await db["fx-series"].count()).toBe(2);
  });

  it("C6 — an EUR/USD row does not answer a USD/EUR read, and an absent row is a cold cache", async () => {
    await appendFxSeries(makeSeries(), FETCHED_AT);

    expect(await readFxSeries("USD", "EUR")).toBeNull();
  });

  it("C6 — an empty fetched series is never served as rates", async () => {
    await appendFxSeries(makeSeries({ points: [] }), FETCHED_AT);

    expect(await readFxSeries("EUR", "USD")).toBeNull();
  });

  it("C2 — appends only uncached timestamps, ascending, and never alters a cached date's rate", async () => {
    await appendFxSeries(makeSeries(), FETCHED_AT);

    const merged = await appendFxSeries(
      makeSeries({
        points: [
          { timestamp: FETCHED_AT + DAY_MS, rate: 1.3 },
          { timestamp: FETCHED_AT, rate: 9.9 },
          { timestamp: FETCHED_AT - DAY_MS, rate: 8.8 },
        ],
      }),
      FETCHED_AT + DAY_MS,
    );

    expect(merged.points).toEqual([
      { timestamp: FETCHED_AT - DAY_MS, rate: 1.1 },
      { timestamp: FETCHED_AT, rate: 1.2 },
      { timestamp: FETCHED_AT + DAY_MS, rate: 1.3 },
    ]);
    expect(merged.fetchedAt).toBe(FETCHED_AT + DAY_MS);
    expect(await readFxSeries("EUR", "USD")).toEqual(merged);
  });

  it("C2 — a duplicate timestamp inside one fetched series is stored once, first point kept", async () => {
    const merged = await appendFxSeries(
      makeSeries({
        points: [
          { timestamp: FETCHED_AT, rate: 1.2 },
          { timestamp: FETCHED_AT, rate: 9.9 },
        ],
      }),
      FETCHED_AT,
    );

    expect(merged.points).toEqual([{ timestamp: FETCHED_AT, rate: 1.2 }]);
  });

  it("C11 — a refresh appending no new day still updates fetchedAt and leaves every rate as stored", async () => {
    const stored = await appendFxSeries(makeSeries(), FETCHED_AT);

    const refreshed = await appendFxSeries(
      makeSeries({ points: [{ timestamp: FETCHED_AT, rate: 9.9 }] }),
      FETCHED_AT + 3_600_000,
    );

    expect(refreshed.points).toEqual(stored.points);
    expect(refreshed.fetchedAt).toBe(FETCHED_AT + 3_600_000);
    expect(await readFxSeries("EUR", "USD")).toEqual(refreshed);
  });

  it("C2 — a failed store write returns the fetched-on-stored merge and stores nothing", async () => {
    const stored = await appendFxSeries(makeSeries(), FETCHED_AT);

    vi.spyOn(db["fx-series"], "put").mockRejectedValueOnce(
      new Error("QuotaExceededError"),
    );

    const served = await appendFxSeries(
      makeSeries({
        points: [
          { timestamp: FETCHED_AT, rate: 9.9 },
          { timestamp: FETCHED_AT + DAY_MS, rate: 1.3 },
        ],
      }),
      FETCHED_AT + DAY_MS,
    );

    expect(served).toEqual({
      ...stored,
      points: [
        { timestamp: FETCHED_AT - DAY_MS, rate: 1.1 },
        { timestamp: FETCHED_AT, rate: 1.2 },
        { timestamp: FETCHED_AT + DAY_MS, rate: 1.3 },
      ],
      fetchedAt: FETCHED_AT + DAY_MS,
    });
    expect(await readFxSeries("EUR", "USD")).toEqual(stored);
  });

  it("C8 — clearing the FX cache leaves the other stores' rows and keeps the clear after a reopen", async () => {
    await db.sources.put(makeSource());
    await appendFxSeries(makeSeries(), FETCHED_AT);

    await clearFxSeries();

    expect(await readFxSeries("EUR", "USD")).toBeNull();
    expect(await db.sources.get("src_strike")).toEqual(makeSource());

    db.close();
    await db.open();

    expect(await readFxSeries("EUR", "USD")).toBeNull();
    expect(await db.sources.get("src_strike")).toEqual(makeSource());
  });
});

describe("fx cache freshness", () => {
  it("C4 — a stamp inside the one-day window is fresh and one at the window is not", async () => {
    const row = { ...makeSeries(), fetchedAt: FETCHED_AT };

    expect(FX_CACHE_STALE_MS).toBe(86_400_000);
    expect(isFxCacheFresh(row, FETCHED_AT)).toBe(true);
    expect(isFxCacheFresh(row, FETCHED_AT + FX_CACHE_STALE_MS - 1)).toBe(true);
    expect(isFxCacheFresh(row, FETCHED_AT + FX_CACHE_STALE_MS)).toBe(false);
    expect(isFxCacheFresh(row, FETCHED_AT + FX_CACHE_STALE_MS * 2)).toBe(false);
  });

  it("C4 — a stamp in the future, from a device clock that moved back, is stale", async () => {
    const row = { ...makeSeries(), fetchedAt: FETCHED_AT };

    expect(isFxCacheFresh(row, FETCHED_AT - 1)).toBe(false);
    expect(isFxCacheFresh(row, FETCHED_AT - FX_CACHE_STALE_MS)).toBe(false);
  });
});
