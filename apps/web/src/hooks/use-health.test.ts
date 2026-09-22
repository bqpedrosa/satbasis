import { describe, expect, it } from "vitest";
import { HEALTH_QUERY_KEY } from "./use-health";

describe("useHealth", () => {
  it("exposes a stable query key", () => {
    expect(HEALTH_QUERY_KEY).toEqual(["health"]);
  });
});
