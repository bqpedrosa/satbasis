import { afterEach, describe, expect, it, vi } from "vitest";
import { app, createApp } from "../../app";
import { env } from "../../lib";
import { expectError, expectSuccess } from "../../test/json-response";
import { stubUpstreams } from "../../test/stub-upstreams";
import type { HealthResponse } from ".";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GET /api/v1/health", () => {
  it("returns the standard success envelope", async () => {
    const res = await app.request("/api/v1/health");
    expect(res.status).toBe(200);

    const data = await expectSuccess<HealthResponse>(res);
    expect(data.status).toBe("ok");
    expect(data.service).toBe("satbasis-api");
    expect(data.version).toBe("");
  });

  it("omits version info when verbose is explicitly false", async () => {
    const res = await app.request("/api/v1/health?verbose=false");
    expect(res.status).toBe(200);

    const data = await expectSuccess<HealthResponse>(res);
    expect(data.version).toBe("");
  });

  it("returns verbose version info when requested", async () => {
    const res = await app.request("/api/v1/health?verbose=true");
    const data = await expectSuccess<HealthResponse>(res);
    expect(data.version).toBe("0.1.0");
  });

  it("returns a not found error envelope for unknown routes", async () => {
    const res = await app.request("/api/v1/unknown");
    expect(res.status).toBe(404);

    const error = await expectError(res);
    expect(error.code).toBe("NOT_FOUND");
  });

  it("allows cross-origin requests from the configured origin", async () => {
    const res = await app.request("/api/v1/health", {
      headers: { Origin: "http://localhost:3000" },
    });

    expect(res.headers.get("access-control-allow-origin")).toBe(
      "http://localhost:3000",
    );
  });

  it.each([
    ["price", "/api/v1/price/series?currency=USD"],
    [
      "FX",
      "/api/v1/fx/series?baseCurrency=EUR&quoteCurrency=USD&startDate=2024-01-01&endDate=2024-01-31",
    ],
    ["chain", "/api/v1/chain/tip"],
  ])(
    "answers without an origin and leaves the query budget unspent for %s",
    async (_label, path) => {
      stubUpstreams();
      const application = createApp({
        config: { ...env, CHAIN_RATE_LIMIT_BUDGET: 1 },
      });
      const bind = { incoming: { socket: { remoteAddress: "203.0.113.9" } } };

      const health = await application.request("/api/v1/health", {}, bind);
      const query = await application.request(path, {}, bind);

      expect(health.status).toBe(200);
      expect(query.status).toBe(200);
    },
  );

  it("answers cross-origin preflight requests", async () => {
    const res = await app.request("/api/v1/health", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "GET",
      },
    });

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(
      "http://localhost:3000",
    );
  });
});
