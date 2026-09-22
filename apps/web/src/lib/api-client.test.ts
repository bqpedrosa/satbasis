import type { ApiResponse } from "@zk-sats/api";
import { describe, expect, it } from "vitest";
import { ApiError, unwrapApi } from "./api-client";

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
