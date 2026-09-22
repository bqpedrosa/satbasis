import { describe, expect, it } from "vitest";
import { app } from "../../app";
import type { ApiResponse } from "../../lib";
import type { HealthResponse } from ".";

const asApiResponse = <T>(json: unknown): ApiResponse<T> =>
  json as ApiResponse<T>;

const expectSuccess = async (res: Response) => {
  const body = asApiResponse<HealthResponse>(await res.json());
  expect(body.success).toBe(true);
  if (!body.success) throw new Error("expected success response");
  return body;
};

describe("GET /api/v1/health", () => {
  it("returns the standard success envelope", async () => {
    const res = await app.request("/api/v1/health");
    expect(res.status).toBe(200);

    const body = await expectSuccess(res);
    expect(body.data.status).toBe("ok");
    expect(body.data.service).toBe("zk-sats-api");
    expect(body.data.version).toBe("");
  });

  it("omits version info when verbose is explicitly false", async () => {
    const res = await app.request("/api/v1/health?verbose=false");
    expect(res.status).toBe(200);

    const body = await expectSuccess(res);
    expect(body.data.version).toBe("");
  });

  it("returns verbose version info when requested", async () => {
    const res = await app.request("/api/v1/health?verbose=true");
    const body = await expectSuccess(res);
    expect(body.data.version).toBe("0.1.0");
  });

  it("returns a not found error envelope for unknown routes", async () => {
    const res = await app.request("/api/v1/unknown");
    expect(res.status).toBe(404);

    const body = asApiResponse<HealthResponse>(await res.json());
    expect(body.success).toBe(false);
    if (body.success) throw new Error("expected error response");
    expect(body.error.code).toBe("NOT_FOUND");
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
