import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import {
  expectError,
  expectSuccess,
  jsonResponse,
} from "../../test/json-response";
import type { PortfolioSnapshotResponse } from ".";

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2024, 5, 1);

const AT_DAYS_AGO = [500, 400, 300, 200, 120, 60, 30, 7, 0];
const PRICES = [
  30_000, 35_000, 40_000, 45_000, 50_000, 55_000, 60_000, 62_000, 63_000,
];

const SERIES_PAYLOAD = {
  prices: AT_DAYS_AGO.map((daysAgo, index) => ({
    time: Math.floor((NOW - daysAgo * DAY_MS) / 1000),
    USD: PRICES[index],
  })),
};

const stubProvider = (historical: unknown, historicalStatus = 200) => {
  const fetchMock = vi.fn(async (input: string) =>
    String(input).includes("historical-price")
      ? jsonResponse(historical, historicalStatus)
      : jsonResponse(null, 500),
  );

  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GET /api/v1/portfolio", () => {
  it("returns the snapshot derived from the price series", async () => {
    stubProvider(SERIES_PAYLOAD);

    const res = await app.request("/api/v1/portfolio?currency=USD");

    expect(res.status).toBe(200);
    const data = await expectSuccess<PortfolioSnapshotResponse>(res);
    expect(data.currency).toBe("USD");
    expect(data.sats).toBe(3_720_000);
    expect(data.costBasisMinor).toBe(172_000);
    expect(data.points).toHaveLength(AT_DAYS_AGO.length);
    expect(data.points[0]?.valueMinor).toBe(0);
    expect(data.points.at(-1)?.valueMinor).toBe(234_360);
  });

  it("breaks the stack down by source and marks the unknown basis", async () => {
    stubProvider(SERIES_PAYLOAD);

    const res = await app.request("/api/v1/portfolio?currency=USD");

    const data = await expectSuccess<PortfolioSnapshotResponse>(res);
    expect(data.breakdown.map((entry) => entry.kind).sort()).toEqual([
      "strike-api",
      "unknown",
      "wallet",
    ]);
    const unknown = data.breakdown.find((entry) => entry.kind === "unknown");
    expect(unknown?.sourceId).toBeNull();
    expect(unknown?.sats).toBe(320_000);
  });

  it("reports the unknown-basis, backup-age and sync warnings", async () => {
    stubProvider(SERIES_PAYLOAD);

    const res = await app.request("/api/v1/portfolio?currency=USD");

    const data = await expectSuccess<PortfolioSnapshotResponse>(res);
    expect(data.warnings.map((warning) => warning.kind).sort()).toEqual([
      "backupAge",
      "syncError",
      "unknownBasis",
    ]);
    expect(
      data.warnings.find((warning) => warning.kind === "unknownBasis")?.count,
    ).toBe(1);
  });

  it("defaults to USD when the currency is omitted", async () => {
    stubProvider(SERIES_PAYLOAD);

    const res = await app.request("/api/v1/portfolio");

    const data = await expectSuccess<PortfolioSnapshotResponse>(res);
    expect(data.currency).toBe("USD");
  });

  it("rejects an unsupported currency", async () => {
    stubProvider(SERIES_PAYLOAD);

    const res = await app.request("/api/v1/portfolio?currency=BRL");

    expect(res.status).toBe(400);
    expect((await expectError(res)).code).toBe("VALIDATION_ERROR");
  });

  it("maps a provider failure to a bad gateway", async () => {
    stubProvider(null, 503);

    const res = await app.request("/api/v1/portfolio?currency=USD");

    expect(res.status).toBe(502);
    expect((await expectError(res)).code).toBe("PRICE_PROVIDER_ERROR");
  });
});
