import { describe, expect, it } from "vitest";
import { envSchema } from "./env";

describe("envSchema", () => {
  it("leaves the relay bind host unset unless HOST is configured", () => {
    expect(envSchema.parse({}).HOST).toBeUndefined();
    expect(envSchema.parse({ HOST: "127.0.0.1" }).HOST).toBe("127.0.0.1");
  });

  it("defaults the trusted proxy hop count to zero", () => {
    expect(envSchema.parse({}).TRUSTED_PROXY_HOPS).toBe(0);
  });

  it.each(["-1", "1.5", "not-a-number"])(
    "refuses a trusted proxy hop count of %s",
    (value) => {
      expect(envSchema.safeParse({ TRUSTED_PROXY_HOPS: value }).success).toBe(
        false,
      );
    },
  );

  it("accepts a whole trusted proxy hop count", () => {
    expect(
      envSchema.parse({ TRUSTED_PROXY_HOPS: "2" }).TRUSTED_PROXY_HOPS,
    ).toBe(2);
  });

  it("defaults the chain knobs", () => {
    const parsed = envSchema.parse({});

    expect(parsed.CHAIN_UPSTREAM_BASE_URL).toBe("https://mempool.space");
    expect(parsed.CHAIN_UPSTREAM_ALLOWED_HOSTS).toBe("mempool.space");
    expect(parsed.CHAIN_RATE_LIMIT_BUDGET).toBe(120);
    expect(parsed.CHAIN_RATE_LIMIT_WINDOW_MS).toBe(60_000);
    expect(parsed.CHAIN_UPSTREAM_TIMEOUT_MS).toBe(5_000);
  });

  it("accepts an upstream whose host the allowlist does not name", () => {
    const parsed = envSchema.parse({
      CHAIN_UPSTREAM_BASE_URL: "https://blockstream.info",
    });

    expect(parsed.CHAIN_UPSTREAM_BASE_URL).toBe("https://blockstream.info");
  });

  it("refuses a malformed upstream URL", () => {
    expect(
      envSchema.safeParse({ CHAIN_UPSTREAM_BASE_URL: "not a url" }).success,
    ).toBe(false);
  });
});
