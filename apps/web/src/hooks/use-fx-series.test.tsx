import type { FxSeries, LedgerEvent } from "@satbasis/core";
import { renderHook, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { derivePortfolioSnapshot } from "@/lib";
import {
  appendFxSeries,
  clearFxSeries,
  FX_CACHE_STALE_MS,
  readFxSeries,
} from "@/lib/db";
import { db } from "@/lib/db/client";
import { makeLedgerEvent, makePriceSeries, server } from "@/mocks";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { useFxSeries } from "./use-fx-series";

const JAN_01 = Date.UTC(2024, 0, 1);
const JAN_10 = Date.UTC(2024, 0, 10);
const FEB_20 = Date.UTC(2024, 1, 20);
const FEB_29 = Date.UTC(2024, 1, 29);
const SNAPSHOT_NOW = FEB_29 + 3_600_000;
const NOW = SNAPSHOT_NOW;
const STALE_FETCHED_AT = NOW - FX_CACHE_STALE_MS - 1_000;

const CACHED_SERIES: FxSeries = {
  baseCurrency: "EUR",
  quoteCurrency: "USD",
  points: [
    { timestamp: JAN_01, rate: 1.1 },
    { timestamp: JAN_10, rate: 1.1 },
  ],
};

const FULL_SERIES: FxSeries = {
  baseCurrency: "EUR",
  quoteCurrency: "USD",
  points: [
    { timestamp: JAN_01, rate: 1.1 },
    { timestamp: JAN_10, rate: 1.1 },
    { timestamp: FEB_20, rate: 1.1 },
    { timestamp: FEB_29, rate: 1.2 },
  ],
};

const stubFxSeries = (series: FxSeries) => {
  const requests: string[] = [];

  server.use(
    http.get("*/api/v1/fx/series", ({ request }) => {
      requests.push(request.url);

      return HttpResponse.json({ success: true, data: series });
    }),
  );

  return requests;
};

const failFxRequests = () => {
  const requests: string[] = [];

  server.use(
    http.get("*/api/v1/fx/series", ({ request }) => {
      requests.push(request.url);

      return HttpResponse.json(
        {
          success: false,
          error: {
            code: "FX_PROVIDER_ERROR",
            message: "FX request failed",
          },
        },
        { status: 502 },
      );
    }),
  );

  return requests;
};

const seedStoredFx = async (series: FxSeries, fetchedAt: number) => {
  await appendFxSeries(series, fetchedAt);
};

const renderFx = (client = createQueryClient()) =>
  renderHook(() => useFxSeries(), { wrapper: createQueryWrapper(client) });

const makeMixedEvents = (): LedgerEvent[] => [
  makeLedgerEvent({
    id: "evt_eur_leg",
    occurredAt: JAN_10,
    settlementCurrency: "EUR",
    sats: 100_000,
    amountMinor: 5_000,
  }),
  makeLedgerEvent({
    id: "evt_usd_leg",
    occurredAt: JAN_10,
    settlementCurrency: "USD",
    sats: 100_000,
    amountMinor: 6_000,
  }),
];

const snapshotWithFx = (fx: FxSeries | undefined, events: LedgerEvent[]) =>
  derivePortfolioSnapshot(
    {
      events,
      prices: makePriceSeries(),
      fx,
      groups: [],
      sources: [],
      chainState: [],
      unlinkedOutputs: [],
    },
    SNAPSHOT_NOW,
  );

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  await clearFxSeries();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useFxSeries", () => {
  it("C3 — makes exactly one full-history request on a cold cache and stores it", async () => {
    const requests = stubFxSeries(FULL_SERIES);

    const { result } = renderFx();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual(FULL_SERIES);
    expect(requests).toHaveLength(1);
    const requested = requests[0] ?? "";
    const url = new URL(requested, window.location.origin);
    expect(url.origin).toBe(window.location.origin);
    expect(url.pathname).toBe("/api/v1/fx/series");
    expect(requested).toContain("/api/v1/fx/series");
    expect(requested).not.toContain("localhost:4000");
    expect(url.searchParams.get("baseCurrency")).toBe("EUR");
    expect(url.searchParams.get("quoteCurrency")).toBe("USD");
    expect(url.searchParams.get("startDate")).toBe("1999-01-01");
    expect(url.searchParams.get("endDate")).toBeNull();
    expect(await readFxSeries("EUR", "USD")).toEqual({
      ...FULL_SERIES,
      fetchedAt: NOW,
    });
  });

  it("C4 — serves a fresh stored row with no relay request", async () => {
    await seedStoredFx(CACHED_SERIES, NOW);
    const requests = stubFxSeries(FULL_SERIES);

    const { result } = renderFx();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual(CACHED_SERIES);
    expect(requests).toEqual([]);
  });

  it("C3, C2 — appends from the last stored point on a stale row without rewriting a cached rate", async () => {
    await seedStoredFx(CACHED_SERIES, STALE_FETCHED_AT);
    const requests = stubFxSeries({
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      points: [
        { timestamp: JAN_10, rate: 9.9 },
        { timestamp: FEB_20, rate: 1.2 },
      ],
    });

    const { result } = renderFx();

    await waitFor(() => {
      expect(result.current.data?.points).toEqual([
        { timestamp: JAN_01, rate: 1.1 },
        { timestamp: JAN_10, rate: 1.1 },
        { timestamp: FEB_20, rate: 1.2 },
      ]);
    });

    expect(requests).toHaveLength(1);
    const url = new URL(requests[0] ?? "");
    expect(url.searchParams.get("startDate")).toBe("2024-01-10");
    expect(url.searchParams.get("endDate")).toBeNull();
    expect(await readFxSeries("EUR", "USD")).toEqual({
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      points: [
        { timestamp: JAN_01, rate: 1.1 },
        { timestamp: JAN_10, rate: 1.1 },
        { timestamp: FEB_20, rate: 1.2 },
      ],
      fetchedAt: NOW,
    });
  });

  it("C11 — a refresh appending no new day updates fetchedAt so the next read requests nothing", async () => {
    await seedStoredFx(CACHED_SERIES, STALE_FETCHED_AT);
    const requests = stubFxSeries({
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      points: [{ timestamp: JAN_10, rate: 9.9 }],
    });

    const first = renderFx();

    await waitFor(() => {
      expect(first.result.current.isSuccess).toBe(true);
    });

    expect(first.result.current.data).toEqual(CACHED_SERIES);
    expect(await readFxSeries("EUR", "USD")).toEqual({
      ...CACHED_SERIES,
      fetchedAt: NOW,
    });

    first.unmount();
    const second = renderFx();

    await waitFor(() => {
      expect(second.result.current.isSuccess).toBe(true);
    });

    expect(second.result.current.data).toEqual(CACHED_SERIES);
    expect(requests).toHaveLength(1);
  });

  it("C13 — swallows a failed store write and serves the fetched series", async () => {
    const requests = stubFxSeries(FULL_SERIES);

    vi.spyOn(db["fx-series"], "put").mockRejectedValueOnce(
      new Error("QuotaExceededError"),
    );

    const { result } = renderFx();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual(FULL_SERIES);
    expect(result.current.isError).toBe(false);
    expect(requests).toHaveLength(1);
    expect(await readFxSeries("EUR", "USD")).toBeNull();
  });

  it("C13 — swallows a failed store write on a warm store and serves the merged fetched series", async () => {
    await seedStoredFx(CACHED_SERIES, STALE_FETCHED_AT);
    const requests = stubFxSeries({
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      points: [
        { timestamp: JAN_10, rate: 9.9 },
        { timestamp: FEB_20, rate: 1.2 },
      ],
    });
    vi.spyOn(db["fx-series"], "put").mockRejectedValueOnce(
      new Error("QuotaExceededError"),
    );

    const { result } = renderFx();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.points).toEqual([
      { timestamp: JAN_01, rate: 1.1 },
      { timestamp: JAN_10, rate: 1.1 },
      { timestamp: FEB_20, rate: 1.2 },
    ]);
    expect(result.current.isError).toBe(false);
    expect(requests).toHaveLength(1);
    expect(await readFxSeries("EUR", "USD")).toEqual({
      ...CACHED_SERIES,
      fetchedAt: STALE_FETCHED_AT,
    });
  });

  it("C10 — keeps serving the stored series when a warm refresh fails", async () => {
    const cached: FxSeries = {
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      points: [
        { timestamp: JAN_10, rate: 1.1 },
        { timestamp: FEB_29, rate: 1.2 },
      ],
    };
    await seedStoredFx(cached, STALE_FETCHED_AT);
    const requests = failFxRequests();

    const { result } = renderFx();

    await waitFor(() => {
      expect(requests).toHaveLength(1);
    });
    expect(result.current.data).toEqual(cached);

    const snapshot = snapshotWithFx(result.current.data, makeMixedEvents());

    expect(snapshot.currency).toBe("USD");
    expect(snapshot.gain?.costBasisMinor).toBe(11_500);
  });

  it("C1 — airplane mode: a fresh-client re-read over the stored row derives the online reading", async () => {
    stubFxSeries(FULL_SERIES);

    const online = renderFx();

    await waitFor(() => {
      expect(online.result.current.isSuccess).toBe(true);
    });

    const onlineSnapshot = snapshotWithFx(
      online.result.current.data,
      makeMixedEvents(),
    );

    expect(onlineSnapshot.gain?.costBasisMinor).toBe(11_500);

    online.unmount();
    vi.setSystemTime(NOW + FX_CACHE_STALE_MS + 1_000);
    failFxRequests();

    const offline = renderFx();

    await waitFor(() => {
      expect(offline.result.current.isSuccess).toBe(true);
    });

    expect(offline.result.current.data).toEqual(FULL_SERIES);

    const offlineSnapshot = snapshotWithFx(
      offline.result.current.data,
      makeMixedEvents(),
    );

    expect(offlineSnapshot.currency).toBe(onlineSnapshot.currency);
    expect(offlineSnapshot.gain?.costBasisMinor).toBe(
      onlineSnapshot.gain?.costBasisMinor,
    );
    expect(offlineSnapshot.gain?.costBasisMinor).toBe(11_500);
  });

  it("C9 — yields no series on a cold failure so a foreign lot falls to unknown coverage, and writes no row", async () => {
    failFxRequests();

    const { result } = renderFx();

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.data).toBeUndefined();
    expect(await readFxSeries("EUR", "USD")).toBeNull();

    const snapshot = snapshotWithFx(result.current.data, [
      makeLedgerEvent({
        id: "evt_eur_leg",
        occurredAt: JAN_10,
        settlementCurrency: "EUR",
        sats: 400_000,
        amountMinor: 5_000,
      }),
      makeLedgerEvent({
        id: "evt_usd_leg",
        occurredAt: JAN_10,
        settlementCurrency: "USD",
        sats: 100_000,
        amountMinor: 6_000,
      }),
      makeLedgerEvent({
        id: "evt_zero_leg",
        occurredAt: JAN_10,
        settlementCurrency: "USD",
        sats: 1_000,
        amountMinor: 0,
      }),
    ]);

    expect(snapshot.coverage.unknownSats).toBe(400_000);
    expect(snapshot.coverage.knownBasisMinor).toBe(6_000);
    expect(snapshot.coverage.knownSats).toBe(101_000);
    expect(snapshot.gain?.costBasisMinor).toBe(6_000);
  });

  it("answers the requested range through the mock handler", async () => {
    const response = await fetch(
      "http://localhost:4000/api/v1/fx/series?baseCurrency=EUR&quoteCurrency=USD&startDate=2024-01-10&endDate=2024-02-20",
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      success: boolean;
      data: FxSeries;
    };
    expect(body.success).toBe(true);
    expect(body.data.baseCurrency).toBe("EUR");
    expect(body.data.quoteCurrency).toBe("USD");
    expect(body.data.points).toEqual([
      { timestamp: JAN_10, rate: 1.1 },
      { timestamp: FEB_20, rate: 1.1 },
    ]);

    const invertedResponse = await fetch(
      "http://localhost:4000/api/v1/fx/series?baseCurrency=USD&quoteCurrency=EUR&startDate=2024-01-01&endDate=2024-01-10",
    );

    expect(invertedResponse.status).toBe(200);
    const invertedBody = (await invertedResponse.json()) as {
      success: boolean;
      data: FxSeries;
    };
    expect(invertedBody.success).toBe(true);
    expect(invertedBody.data.baseCurrency).toBe("USD");
    expect(invertedBody.data.quoteCurrency).toBe("EUR");
    expect(invertedBody.data.points).toEqual([
      { timestamp: JAN_01, rate: 0.9090909090909091 },
      { timestamp: JAN_10, rate: 0.9090909090909091 },
    ]);
  });
});
