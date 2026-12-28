import { describe, expect, it } from "vitest";
import { app } from "../../app";
import { expectError, expectSuccess } from "../../test/json-response";
import type { HealthResponse } from ".";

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
