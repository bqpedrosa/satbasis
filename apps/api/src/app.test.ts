import { afterEach, describe, expect, it, vi } from "vitest";
import { app, createApp } from "./app";
import { type Env, env } from "./lib";
import { completedEntries, createCapturedLogger } from "./test/captured-logger";
import { expectError } from "./test/json-response";
import { stubUpstreams } from "./test/stub-upstreams";

const PEER = "203.0.113.9";
const OTHER_PEER = "203.0.113.10";
const PRICE_PATH = "/api/v1/price/series?currency=USD";
const FX_PATH =
  "/api/v1/fx/series?baseCurrency=EUR&quoteCurrency=USD&startDate=2024-01-01&endDate=2024-01-31";
const CHAIN_PATH = "/api/v1/chain/tip";

const setup = (overrides: Partial<Env> = {}) =>
  createApp({ config: { ...env, ...overrides } });

const request = (
  application: ReturnType<typeof createApp>,
  path: string,
  remoteAddress = PEER,
) => application.request(path, {}, { incoming: { socket: { remoteAddress } } });

afterEach(() => {
  vi.unstubAllGlobals();
});

const REMOVED_ROUTES = [
  { method: "GET", path: "/api/v1/ledger/events" },
  { method: "POST", path: "/api/v1/ledger/events/evt_missing/pair" },
  { method: "DELETE", path: "/api/v1/ledger/events/evt_missing/pair" },
  {
    method: "PATCH",
    path: "/api/v1/ledger/events/evt_missing/classification",
  },
  { method: "GET", path: "/api/v1/portfolio" },
];

const FORBIDDEN_LOG_FIELDS = [
  "path",
  "pathname",
  "url",
  "query",
  "address",
  "body",
  "headers",
  "remoteAddress",
  "xForwardedFor",
];

describe("removed routes", () => {
  it.each(REMOVED_ROUTES)(
    "returns a not found error envelope for $method $path",
    async ({ method, path }) => {
      const res = await app.request(path, { method });

      expect(res.status).toBe(404);
      expect((await expectError(res)).code).toBe("NOT_FOUND");
    },
  );
});

describe("unexpected failures", () => {
  it("answers a failure that is not an AppError with the internal-error envelope", async () => {
    const captured = createCapturedLogger();
    const application = createApp({
      config: { ...env, CHAIN_UPSTREAM_BASE_URL: "not a url" },
      appLogger: captured.logger,
    });

    const res = await application.request(
      "/api/v1/chain/utxos?address=1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
      {},
      { incoming: { socket: { remoteAddress: "203.0.113.9" } } },
    );

    expect(res.status).toBe(500);
    const error = await expectError(res);
    expect(error.code).toBe("INTERNAL_SERVER_ERROR");
    expect(error.message).toBe("An unexpected error occurred");

    const failure = captured
      .entries()
      .find((entry) => entry.msg === "unhandled error");
    expect(failure).toBeDefined();
    expect(failure?.err).toBeDefined();
  });
});

describe("request completed log line", () => {
  it("carries the method, status, latency and hashed client id and no request-derived field", async () => {
    const captured = createCapturedLogger();
    const application = createApp({ config: env, appLogger: captured.logger });

    await application.request(
      "/api/v1/health",
      { method: "GET" },
      { incoming: { socket: { remoteAddress: "203.0.113.9" } } },
    );

    const [entry] = completedEntries(captured);

    expect(entry?.method).toBe("GET");
    expect(entry?.status).toBe(200);
    expect(typeof entry?.durationMs).toBe("number");
    expect(entry?.clientId).toMatch(/^[0-9a-f]{64}$/);
    for (const field of FORBIDDEN_LOG_FIELDS) {
      expect(entry).not.toHaveProperty(field);
    }
  });

  it("logs the same shape for a route that is not the chain route", async () => {
    const captured = createCapturedLogger();
    const application = createApp({ config: env, appLogger: captured.logger });

    await application.request(
      "/api/v1/missing/route",
      {},
      { incoming: { socket: { remoteAddress: "203.0.113.9" } } },
    );

    const [entry] = completedEntries(captured);

    expect(entry?.status).toBe(404);
    expect(entry).not.toHaveProperty("path");
    expect(entry?.clientId).toMatch(/^[0-9a-f]{64}$/);
  });

  it("keeps the middleware, the client identifier and the completion line on a path with an encoded line terminator", async () => {
    const captured = createCapturedLogger();
    const application = createApp({ config: env, appLogger: captured.logger });

    const res = await application.request(
      "/api/v1/chain/utxos%0A",
      { method: "GET" },
      { incoming: { socket: { remoteAddress: "203.0.113.9" } } },
    );

    expect(res.status).toBe(404);
    expect((await expectError(res)).code).toBe("NOT_FOUND");

    const entries = completedEntries(captured);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.status).toBe(404);
    expect(entries[0]?.clientId).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("shared relay access control", () => {
  it("shares one per-client budget across chain, price and FX", async () => {
    const fetchMock = stubUpstreams();
    const application = setup({ CHAIN_RATE_LIMIT_BUDGET: 3 });

    expect((await request(application, PRICE_PATH)).status).toBe(200);
    expect((await request(application, FX_PATH)).status).toBe(200);
    expect((await request(application, CHAIN_PATH)).status).toBe(200);
    const callsBeforeRefusal = fetchMock.mock.calls.length;
    const refused = await request(application, CHAIN_PATH);

    expect(refused.status).toBe(429);
    const refusal = await expectError(refused);
    expect(refusal.code).toBe("CHAIN_RATE_LIMITED");
    const details = refusal.details as { retryAfterMs?: unknown };
    expect(typeof details.retryAfterMs).toBe("number");
    expect(details.retryAfterMs).toBeGreaterThanOrEqual(0);
    expect(details.retryAfterMs).toBeLessThanOrEqual(
      env.CHAIN_RATE_LIMIT_WINDOW_MS,
    );
    expect(fetchMock).toHaveBeenCalledTimes(callsBeforeRefusal);
  });

  it("leaves another client served after the shared budget is spent", async () => {
    stubUpstreams();
    const application = setup({ CHAIN_RATE_LIMIT_BUDGET: 1 });

    expect((await request(application, PRICE_PATH)).status).toBe(200);
    expect((await request(application, PRICE_PATH)).status).toBe(429);
    expect((await request(application, FX_PATH, OTHER_PEER)).status).toBe(200);
  });

  it("counts a request whose query fails validation against the shared budget", async () => {
    const fetchMock = stubUpstreams();
    const application = setup({ CHAIN_RATE_LIMIT_BUDGET: 1 });

    const invalid = await request(
      application,
      "/api/v1/price/series?currency=BRL",
    );
    const refused = await request(application, CHAIN_PATH);

    expect(invalid.status).toBe(400);
    expect((await expectError(invalid)).code).toBe("VALIDATION_ERROR");
    expect(refused.status).toBe(429);
    expect((await expectError(refused)).code).toBe("CHAIN_RATE_LIMITED");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
