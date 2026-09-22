import { describe, expect, it } from "vitest";
import { app } from "../app";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe("requestIdMiddleware", () => {
  it("generates and returns an x-request-id header", async () => {
    const res = await app.request("/api/v1/health");

    const id = res.headers.get("x-request-id");
    expect(id).toBeTruthy();
    expect(id).toMatch(UUID_PATTERN);
  });

  it("reuses a valid incoming x-request-id header", async () => {
    const res = await app.request("/api/v1/health", {
      headers: { "x-request-id": "trace-abc-123" },
    });

    expect(res.headers.get("x-request-id")).toBe("trace-abc-123");
  });

  it("replaces an invalid incoming x-request-id header with a generated id", async () => {
    const res = await app.request("/api/v1/health", {
      headers: { "x-request-id": "not a valid id" },
    });

    const id = res.headers.get("x-request-id");
    expect(id).toMatch(UUID_PATTERN);
    expect(id).not.toBe("not a valid id");
  });
});
