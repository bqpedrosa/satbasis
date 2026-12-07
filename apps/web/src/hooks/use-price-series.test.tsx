import { renderHook, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasAskedForPersistence } from "@/lib";
import {
  PRICE_CACHE_STALE_MS,
  readPriceSeries,
  type StoredPriceSeries,
  savePriceSeries,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import { makePriceSeries, server } from "@/mocks";
import { createQueryWrapper } from "../test/query-wrapper";
import { usePriceSeries } from "./use-price-series";

const NOW = Date.UTC(2026, 10, 6, 12, 0, 0);

const fixtureSeries = makePriceSeries();
const FIXTURE_HEAD_TIMESTAMP = fixtureSeries.spotTimestamp ?? 0;

const makeRow = (
  overrides: Partial<StoredPriceSeries> = {},
): StoredPriceSeries => ({
  currency: "USD",
  points: fixtureSeries.points,
  fetchedAt: NOW - 1,
  spotTimestamp: FIXTURE_HEAD_TIMESTAMP,
  ...overrides,
});

const countPriceRequests = () => {
  const requests: string[] = [];

  server.use(
    http.get("*/api/v1/price/series", ({ request }) => {
      requests.push(request.url);

      return HttpResponse.json({ success: true, data: fixtureSeries });
    }),
  );

  return requests;
};

const failPriceRequests = () => {
  let requests = 0;

  server.use(
    http.get("*/api/v1/price/series", () => {
      requests += 1;

      return HttpResponse.json(
        {
          success: false,
          error: {
            code: "PRICE_PROVIDER_ERROR",
            message: "Price request failed",
          },
        },
        { status: 502 },
      );
    }),
  );

  return () => requests;
};

const renderSeries = () =>
  renderHook(() => usePriceSeries("USD"), {
    wrapper: createQueryWrapper(),
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("usePriceSeries", () => {
  it("loads the whole series once when the cache holds nothing", async () => {
    countPriceRequests();

    const { result } = renderSeries();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.currency).toBe("USD");
    expect(result.current.data?.points).toHaveLength(60);
  });

  it("C11 — serves a fresh cached series with no upstream request", async () => {
    const row = makeRow();
    await savePriceSeries(row);
    const requests = countPriceRequests();

    const { result } = renderSeries();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(requests).toEqual([]);
    expect(result.current.data).toEqual(row);
  });

  it("C11 — refetches a stale cached series and stores the answer", async () => {
    await savePriceSeries(
      makeRow({ fetchedAt: NOW - PRICE_CACHE_STALE_MS, spotTimestamp: null }),
    );
    const requests = countPriceRequests();

    const { result } = renderSeries();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(requests).toHaveLength(1);
    expect(await readPriceSeries("USD")).toEqual(
      makeRow({ fetchedAt: NOW, spotTimestamp: FIXTURE_HEAD_TIMESTAMP }),
    );
  });

  it("C12 — a stamp in the future is stale and refetches", async () => {
    await savePriceSeries(makeRow({ fetchedAt: NOW + 1_000 }));
    const requests = countPriceRequests();

    const { result } = renderSeries();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(requests).toHaveLength(1);
  });

  it("C13 — swallows a failed cache write and pays for it with a refetch", async () => {
    const requests = countPriceRequests();
    vi.spyOn(db.prices, "put").mockRejectedValueOnce(
      new Error("QuotaExceededError"),
    );

    const first = renderSeries();

    await waitFor(() => {
      expect(first.result.current.isSuccess).toBe(true);
    });

    expect(first.result.current.data?.currency).toBe("USD");
    expect(first.result.current.isError).toBe(false);
    expect(requests).toHaveLength(1);
    expect(await readPriceSeries("USD")).toBeNull();
    expect(hasAskedForPersistence()).toBe(false);

    first.unmount();

    const second = renderSeries();

    await waitFor(() => {
      expect(second.result.current.isSuccess).toBe(true);
    });

    expect(requests).toHaveLength(2);
  });

  it("C10 — serves the stored series when the relay fails", async () => {
    const row = makeRow({ fetchedAt: NOW - PRICE_CACHE_STALE_MS });
    await savePriceSeries(row);
    failPriceRequests();

    const { result } = renderSeries();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual(row);
    expect(result.current.isError).toBe(false);
  });

  it("reports the relay failure when the cache holds no series", async () => {
    failPriceRequests();

    const { result } = renderSeries();

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.data).toBeUndefined();
  });

  it("C3 — serves a stored empty series as the no-price state", async () => {
    const row = makeRow({ points: [], spotTimestamp: null });
    await savePriceSeries(row);
    countPriceRequests();

    const { result } = renderSeries();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.points).toEqual([]);
  });
});
