import { afterEach, describe, expect, it, vi } from "vitest";
import { app, createApp } from "../../app";
import {
  expectError,
  expectSuccess,
  jsonResponse,
} from "../../test/json-response";
import { stubRejectedFetch } from "../../test/transport-failure";
import { setup, WEB_ORIGIN } from "../../test/web-origin";
import { type FxSeriesResponse, fetchFxSeries } from ".";

const RANGE_QUERY =
  "baseCurrency=EUR&quoteCurrency=USD&startDate=2024-01-01&endDate=2024-01-31";

const SERIES_PAYLOAD = {
  amount: 1,
  base: "EUR",
  start_date: "2024-01-01",
  end_date: "2024-01-31",
  rates: {
    "2024-01-01": { USD: 1.08 },
    "2024-01-31": { USD: 1.12 },
    "2024-01-03": { USD: 1.1 },
    "2023-12-29": { USD: 1.09 },
    "2024-01-02": { USD: 1.0956 },
    "2024-01-04": { EUR: 0.92 },
    "2024-01-05": { USD: 0 },
    "2024-01-08": { USD: -1.2 },
    "2024-01-09": { USD: null },
    "2024-01-10": { USD: "1.1" },
    "not-a-date": { USD: 1.2 },
    "2024-02-01": { USD: 1.3 },
  },
};

const stubProvider = (payload: unknown, status = 200) => {
  const fetchMock = vi.fn(async (input: string) => {
    void input;

    return jsonResponse(payload, status);
  });

  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
};

const expectRefusal = async (url: string) => {
  const fetchMock = stubProvider(SERIES_PAYLOAD);

  const res = await app.request(url);

  expect(res.status).toBe(400);
  expect((await expectError(res)).code).toBe("VALIDATION_ERROR");
  expect(fetchMock).not.toHaveBeenCalled();
};

const expectProviderFailure = async (code: string) => {
  const res = await app.request(`/api/v1/fx/series?${RANGE_QUERY}`);

  expect(res.status).toBe(502);
  expect((await expectError(res)).code).toBe(code);
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GET /api/v1/fx/series access control", () => {
  it("rejects a request from a disallowed origin", async () => {
    const fetchMock = stubProvider(SERIES_PAYLOAD);
    const application = setup(createApp);

    const res = await application.request(`/api/v1/fx/series?${RANGE_QUERY}`, {
      headers: { origin: "https://foreign.test" },
    });

    expect(res.status).toBe(403);
    expect((await expectError(res)).code).toBe("CHAIN_ORIGIN_FORBIDDEN");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("serves the configured origin and a request with no origin", async () => {
    stubProvider(SERIES_PAYLOAD);
    const application = setup(createApp);

    expect(
      (
        await application.request(`/api/v1/fx/series?${RANGE_QUERY}`, {
          headers: { origin: WEB_ORIGIN },
        })
      ).status,
    ).toBe(200);
    expect(
      (await application.request(`/api/v1/fx/series?${RANGE_QUERY}`)).status,
    ).toBe(200);
  });

  it("refuses a foreign origin before validating the query", async () => {
    const fetchMock = stubProvider(SERIES_PAYLOAD);
    const application = setup(createApp);

    const res = await application.request(
      "/api/v1/fx/series?baseCurrency=BRL&quoteCurrency=USD",
      { headers: { origin: "https://foreign.test" } },
    );

    expect(res.status).toBe(403);
    expect((await expectError(res)).code).toBe("CHAIN_ORIGIN_FORBIDDEN");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/v1/fx/series", () => {
  it("returns the normalized series for a requested range", async () => {
    const fetchMock = stubProvider(SERIES_PAYLOAD);

    const res = await app.request(`/api/v1/fx/series?${RANGE_QUERY}`);

    expect(res.status).toBe(200);
    const data = await expectSuccess<FxSeriesResponse>(res);
    expect(data.baseCurrency).toBe("EUR");
    expect(data.quoteCurrency).toBe("USD");
    expect(data.points).toEqual([
      { timestamp: Date.UTC(2024, 0, 1), rate: 1.08 },
      { timestamp: Date.UTC(2024, 0, 2), rate: 1.0956 },
      { timestamp: Date.UTC(2024, 0, 3), rate: 1.1 },
      { timestamp: Date.UTC(2024, 0, 31), rate: 1.12 },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.frankfurter.dev/v1/2024-01-01..2024-01-31?from=EUR&to=USD",
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("returns the inverted pair directly from the upstream", async () => {
    const fetchMock = stubProvider({
      rates: {
        "2024-01-02": { EUR: 0.912 },
        "2024-01-03": { EUR: 0.9091 },
      },
    });

    const res = await app.request(
      "/api/v1/fx/series?baseCurrency=USD&quoteCurrency=EUR&startDate=2024-01-01&endDate=2024-01-31",
    );

    expect(res.status).toBe(200);
    const data = await expectSuccess<FxSeriesResponse>(res);
    expect(data.baseCurrency).toBe("USD");
    expect(data.quoteCurrency).toBe("EUR");
    expect(data.points).toEqual([
      { timestamp: Date.UTC(2024, 0, 2), rate: 0.912 },
      { timestamp: Date.UTC(2024, 0, 3), rate: 0.9091 },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.frankfurter.dev/v1/2024-01-01..2024-01-31?from=USD&to=EUR",
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("defaults an omitted range to the full history through today", async () => {
    const fetchMock = stubProvider({
      rates: { "2024-01-02": { USD: 1.0956 } },
    });

    const res = await app.request(
      "/api/v1/fx/series?baseCurrency=EUR&quoteCurrency=USD",
    );

    expect(res.status).toBe(200);
    const data = await expectSuccess<FxSeriesResponse>(res);
    expect(data.points).toEqual([
      { timestamp: Date.UTC(2024, 0, 2), rate: 1.0956 },
    ]);
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(
      /^https:\/\/api\.frankfurter\.dev\/v1\/1999-01-01\.\.\d{4}-\d{2}-\d{2}\?from=EUR&to=USD$/,
    );
  });

  it("answers an empty points array when no upstream point is usable", async () => {
    stubProvider({
      rates: {
        "2024-01-02": { EUR: 0.92 },
        "2024-01-03": { USD: 0 },
      },
    });

    const res = await app.request(`/api/v1/fx/series?${RANGE_QUERY}`);

    expect(res.status).toBe(200);
    const data = await expectSuccess<FxSeriesResponse>(res);
    expect(data.points).toEqual([]);
  });

  it.each([
    [
      "an unsupported base currency",
      "/api/v1/fx/series?baseCurrency=BRL&quoteCurrency=USD",
    ],
    [
      "an unsupported quote currency",
      "/api/v1/fx/series?baseCurrency=EUR&quoteCurrency=GBP",
    ],
    [
      "the same currency on both sides",
      "/api/v1/fx/series?baseCurrency=EUR&quoteCurrency=EUR",
    ],
    [
      "a malformed start date",
      "/api/v1/fx/series?baseCurrency=EUR&quoteCurrency=USD&startDate=2024-13-01",
    ],
    [
      "a malformed end date",
      "/api/v1/fx/series?baseCurrency=EUR&quoteCurrency=USD&endDate=31-01-2024",
    ],
    [
      "a start date after its end date",
      "/api/v1/fx/series?baseCurrency=EUR&quoteCurrency=USD&startDate=2024-02-01&endDate=2024-01-01",
    ],
  ])(
    "refuses %s with a validation error and no upstream call",
    async (_label, url) => {
      await expectRefusal(url);
    },
  );

  it("maps an upstream non-OK answer to a bad gateway", async () => {
    stubProvider(null, 503);

    await expectProviderFailure("FX_PROVIDER_ERROR");
  });

  it("maps an unreachable upstream to a bad gateway", async () => {
    stubRejectedFetch();

    await expectProviderFailure("FX_PROVIDER_ERROR");
  });

  it("maps an unexpected upstream payload to a bad gateway", async () => {
    stubProvider({ unexpected: true });

    await expectProviderFailure("FX_PROVIDER_INVALID_RESPONSE");
  });

  it("maps a redirected upstream to a bad gateway", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://evil.test/redirected" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await app.request(`/api/v1/fx/series?${RANGE_QUERY}`);

    expect(res.status).toBe(502);
    const refusal = await expectError(res);
    expect(refusal.code).toBe("FX_PROVIDER_ERROR");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalledWith(
      "https://evil.test/redirected",
      expect.anything(),
    );
    const body = JSON.stringify(refusal);
    expect(body).not.toContain("evil.test");
    expect(body).not.toContain("frankfurter");
  });
});

describe("fetchFxSeries", () => {
  it("keeps an aborted caller signal a rejection rather than an FX refusal", async () => {
    const rejection = new DOMException(
      "The operation was aborted.",
      "AbortError",
    );
    const fetchMock = vi.fn(async () => {
      throw rejection;
    });
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    controller.abort();

    await expect(
      fetchFxSeries(
        {
          baseCurrency: "EUR",
          quoteCurrency: "USD",
          startDate: "2024-01-01",
          endDate: "2024-01-31",
        },
        controller.signal,
      ),
    ).rejects.toBe(rejection);
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), {
      signal: controller.signal,
      redirect: "manual",
    });
  });
});
