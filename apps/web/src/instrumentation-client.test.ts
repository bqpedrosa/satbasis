import { describe, expect, it } from "vitest";
import { z } from "zod";
import "./instrumentation-client";

describe("client instrumentation", () => {
  it("disables zod's eval probe under the origin's policy", () => {
    expect(z.core.globalConfig.jitless).toBe(true);
  });
});
