import { describe, expect, it } from "vitest";
import { app, createApp } from "./app";
import { env } from "./lib";
import { completedEntries, createCapturedLogger } from "./test/captured-logger";
import { expectError } from "./test/json-response";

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
