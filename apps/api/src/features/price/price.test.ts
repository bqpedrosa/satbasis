import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import {
  expectError,
  expectSuccess,
  jsonResponse,
} from "../../test/json-response";
import { stubRejectedFetch } from "../../test/transport-failure";
import { fetchPriceSeries, type PriceSeriesResponse } from ".";

const SERIES_PAYLOAD = {
  prices: [
    { time: 3, USD: 300, EUR: 270 },
    { time: 1, USD: 100, EUR: -1 },
    { time: 2, USD: 200, EUR: 180 },
  ],
};

const SPOT_PAYLOAD = { time: 4, USD: 350, EUR: 315 };

type ProviderStub = {
  historical: unknown;
  spot?: unknown;
  historicalStatus?: number;
  spotStatus?: number;
};

const stubProvider = ({
  historical,
  spot,
  historicalStatus = 200,
  spotStatus = 200,
}: ProviderStub) => {
  const fetchMock = vi.fn(async (input: string) =>
    String(input).includes("historical-price")
      ? jsonResponse(historical, historicalStatus)
      : jsonResponse(spot, spotStatus),
  );

  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GET /api/v1/price/series", () => {
  it("returns the normalized series with the current price appended", async () => {
    const fetchMock = stubProvider({
      historical: SERIES_PAYLOAD,
      spot: SPOT_PAYLOAD,
    });

    const res = await app.request("/api/v1/price/series?currency=EUR");

    expect(res.status).toBe(200);
    const data = await expectSuccess<PriceSeriesResponse>(res);
    expect(data.currency).toBe("EUR");
    expect(data.points.map((point) => point.timestamp)).toEqual([
      2000, 3000, 4000,
    ]);
    expect(data.points.at(-1)?.price).toBe(315);
    expect(data.spotTimestamp).toBe(4000);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://mempool.space/api/v1/historical-price?currency=EUR",
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "https://mempool.space/api/v1/prices",
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("does not append a current price older than the series", async () => {
    stubProvider({ historical: SERIES_PAYLOAD, spot: { time: 1, USD: 350 } });

    const res = await app.request("/api/v1/price/series?currency=USD");

    const data = await expectSuccess<PriceSeriesResponse>(res);
    expect(data.points.map((point) => point.timestamp)).toEqual([
      1000, 2000, 3000,
    ]);
    expect(data.spotTimestamp).toBeNull();
  });

  it("keeps the series when the current price request fails", async () => {
    stubProvider({ historical: SERIES_PAYLOAD, spotStatus: 500 });

    const res = await app.request("/api/v1/price/series?currency=USD");

    expect(res.status).toBe(200);
    const data = await expectSuccess<PriceSeriesResponse>(res);
    expect(data.points.map((point) => point.timestamp)).toEqual([
      1000, 2000, 3000,
    ]);
    expect(data.spotTimestamp).toBeNull();
  });

  it("keeps the series when the current price carries no usable value", async () => {
    stubProvider({ historical: SERIES_PAYLOAD, spot: { time: 4, USD: -1 } });

    const res = await app.request("/api/v1/price/series?currency=USD");

    const data = await expectSuccess<PriceSeriesResponse>(res);
    expect(data.points.map((point) => point.timestamp)).toEqual([
      1000, 2000, 3000,
    ]);
    expect(data.spotTimestamp).toBeNull();
  });

  it("defaults to USD when the currency is omitted", async () => {
    stubProvider({ historical: SERIES_PAYLOAD, spot: SPOT_PAYLOAD });

    const res = await app.request("/api/v1/price/series");

    const data = await expectSuccess<PriceSeriesResponse>(res);
    expect(data.currency).toBe("USD");
    expect(data.spotTimestamp).toBe(4000);
  });

  it("rejects an unsupported currency", async () => {
    stubProvider({ historical: SERIES_PAYLOAD, spot: SPOT_PAYLOAD });

    const res = await app.request("/api/v1/price/series?currency=BRL");

    expect(res.status).toBe(400);
    expect((await expectError(res)).code).toBe("VALIDATION_ERROR");
  });

  it("maps a provider failure to a bad gateway", async () => {
    stubProvider({
      historical: null,
      historicalStatus: 503,
      spot: SPOT_PAYLOAD,
    });

    const res = await app.request("/api/v1/price/series?currency=USD");

    expect(res.status).toBe(502);
    expect((await expectError(res)).code).toBe("PRICE_PROVIDER_ERROR");
  });

  it("maps an unexpected provider payload to a bad gateway", async () => {
    stubProvider({
      historical: { prices: [{ time: "nope" }] },
      spot: SPOT_PAYLOAD,
    });

    const res = await app.request("/api/v1/price/series?currency=USD");

    expect(res.status).toBe(502);
    expect((await expectError(res)).code).toBe(
      "PRICE_PROVIDER_INVALID_RESPONSE",
    );
  });

  it("maps a rejected provider request to a bad gateway", async () => {
    stubRejectedFetch();

    const res = await app.request("/api/v1/price/series?currency=USD");

    expect(res.status).toBe(502);
    expect((await expectError(res)).code).toBe("PRICE_PROVIDER_ERROR");
  });
});

describe("fetchPriceSeries", () => {
  it("C12 — keeps an aborted caller signal a rejection rather than a price refusal", async () => {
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

    await expect(fetchPriceSeries("USD", controller.signal)).rejects.toBe(
      rejection,
    );
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), {
      signal: controller.signal,
    });
  });
});
