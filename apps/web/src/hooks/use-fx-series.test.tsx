import { renderHook, waitFor } from "@testing-library/react";
import type { FxSeries, LedgerEvent } from "@zk-sats/core";
import { HttpResponse, http } from "msw/http";
import { describe, expect, it } from "vitest";
import { derivePortfolioSnapshot, QUERY_KEYS } from "@/lib";
import { makeLedgerEvent, makePriceSeries, server } from "@/mocks";
import { createQueryClient, createQueryWrapper } from "../test/query-wrapper";
import { useFxSeries } from "./use-fx-series";

const JAN_01 = Date.UTC(2024, 0, 1);
const JAN_10 = Date.UTC(2024, 0, 10);
const FEB_20 = Date.UTC(2024, 1, 20);
const FEB_29 = Date.UTC(2024, 1, 29);
const SNAPSHOT_NOW = FEB_29 + 3_600_000;

const CACHED_SERIES: FxSeries = {
  baseCurrency: "EUR",
  quoteCurrency: "USD",
  points: [
    { timestamp: JAN_01, rate: 1.1 },
    { timestamp: JAN_10, rate: 1.1 },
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

const primeFxCache = (series: FxSeries) => {
  const client = createQueryClient();

  client.setQueryData(QUERY_KEYS.fx.series, series);

  return client;
};

const renderFx = (client = createQueryClient()) =>
  renderHook(() => useFxSeries(), { wrapper: createQueryWrapper(client) });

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

describe("useFxSeries", () => {
  it("makes exactly one full-history request on a cold cache", async () => {
    const fetched: FxSeries = {
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      points: [
        { timestamp: JAN_01, rate: 1.1 },
        { timestamp: JAN_10, rate: 1.1 },
        { timestamp: FEB_20, rate: 1.1 },
        { timestamp: FEB_29, rate: 1.2 },
      ],
    };
    const requests = stubFxSeries(fetched);

    const { result } = renderFx();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual(fetched);
    expect(requests).toHaveLength(1);
    const url = new URL(requests[0] ?? "");
    expect(url.origin).toBe("http://localhost:4000");
    expect(url.pathname).toBe("/api/v1/fx/series");
    expect(url.searchParams.get("baseCurrency")).toBe("EUR");
    expect(url.searchParams.get("quoteCurrency")).toBe("USD");
    expect(url.searchParams.get("startDate")).toBe("1999-01-01");
    expect(url.searchParams.get("endDate")).toBeNull();
  });

  it("appends only new dates on a warm cache without rewriting a cached date", async () => {
    const requests = stubFxSeries({
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      points: [
        { timestamp: JAN_10, rate: 9.9 },
        { timestamp: FEB_20, rate: 1.2 },
      ],
    });

    const { result } = renderFx(primeFxCache(CACHED_SERIES));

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
  });

  it("keeps serving the cached series when a warm refresh fails", async () => {
    const cached: FxSeries = {
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      points: [
        { timestamp: JAN_10, rate: 1.1 },
        { timestamp: FEB_29, rate: 1.2 },
      ],
    };
    const requests = failFxRequests();

    const { result } = renderFx(primeFxCache(cached));

    await waitFor(() => {
      expect(requests).toHaveLength(1);
    });
    expect(result.current.data).toEqual(cached);

    const snapshot = snapshotWithFx(result.current.data, [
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
    ]);

    expect(snapshot.currency).toBe("USD");
    expect(snapshot.gain?.costBasisMinor).toBe(11_500);
  });

  it("yields no series on a cold failure so a foreign lot falls to unknown coverage", async () => {
    failFxRequests();

    const { result } = renderFx();

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.data).toBeUndefined();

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
