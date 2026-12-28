import type { ApiResponse } from "@satbasis/api";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiClient, unwrapApi } from "./api-client";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("apiClient", () => {
  it("builds relay requests against same-origin /api with no configured origin", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    await apiClient.api.v1.fx.series.$get({
      query: {
        baseCurrency: "EUR",
        quoteCurrency: "USD",
        startDate: "2024-01-01",
      },
    });

    const requestedUrl = String(fetchSpy.mock.calls[0]?.[0]);

    expect(requestedUrl.startsWith("/api/")).toBe(true);
    const resolvedUrl = new URL(requestedUrl, "https://document.example");
    expect(resolvedUrl.origin).toBe("https://document.example");
    expect(resolvedUrl.pathname).toBe("/api/v1/fx/series");
    expect(requestedUrl).not.toContain("localhost:4000");
  });
});

const createResponse = <T>(
  ok: boolean,
  status: number,
  payload: ApiResponse<T>,
) =>
  Promise.resolve({
    ok,
    status,
    json: async () => payload,
  });

describe("unwrapApi", () => {
  it("returns the data payload on success", async () => {
    const result = await unwrapApi(
      createResponse(true, 200, { success: true, data: { status: "ok" } }),
    );
    expect(result).toEqual({ status: "ok" });
  });

  it("throws a typed ApiError on an error envelope", async () => {
    const request = unwrapApi(
      createResponse(false, 404, {
        success: false,
        error: { code: "NOT_FOUND", message: "Route not found" },
      }),
    );

    await expect(request).rejects.toBeInstanceOf(ApiError);
    await expect(request).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
      message: "Route not found",
    });
  });

  it("carries the envelope's details on the typed error", async () => {
    const request = unwrapApi(
      createResponse(false, 429, {
        success: false,
        error: {
          code: "CHAIN_RATE_LIMITED",
          message: "Too many chain requests",
          details: { retryAfterMs: 4500 },
        },
      }),
    );

    await expect(request).rejects.toMatchObject({
      status: 429,
      code: "CHAIN_RATE_LIMITED",
      details: { retryAfterMs: 4500 },
    });
  });

  it("leaves the details absent when the envelope carries none", async () => {
    const request = unwrapApi(
      createResponse(false, 502, {
        success: false,
        error: { code: "CHAIN_UPSTREAM_ERROR", message: "Upstream failed" },
      }),
    );

    await expect(request).rejects.toMatchObject({
      code: "CHAIN_UPSTREAM_ERROR",
      details: undefined,
    });
  });

  it("falls back to UNKNOWN_ERROR when the envelope is malformed", async () => {
    const request = unwrapApi(
      createResponse(false, 500, {} as ApiResponse<unknown>),
    );

    await expect(request).rejects.toMatchObject({
      status: 500,
      code: "UNKNOWN_ERROR",
    });
  });
});
