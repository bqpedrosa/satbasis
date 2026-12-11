import { describe, expect, it } from "vitest";
import { resolveWorkerBound } from "./worker-bound";

describe("resolveWorkerBound", () => {
  it("bounds by half the parallelism, at least one", () => {
    expect(resolveWorkerBound(12, Number.NaN)).toBe(6);
    expect(resolveWorkerBound(4, Number.NaN)).toBe(2);
    expect(resolveWorkerBound(2, Number.NaN)).toBe(1);
    expect(resolveWorkerBound(1, Number.NaN)).toBe(1);
  });

  it("clamps a positive-integer request to the bound and narrows below it", () => {
    expect(resolveWorkerBound(12, 64)).toBe(6);
    expect(resolveWorkerBound(12, 2)).toBe(2);
  });

  it("falls back to the bound for an absent, zero or non-integer request", () => {
    expect(resolveWorkerBound(12, Number.NaN)).toBe(6);
    expect(resolveWorkerBound(12, 0)).toBe(6);
    expect(resolveWorkerBound(12, 1.5)).toBe(6);
  });
});
