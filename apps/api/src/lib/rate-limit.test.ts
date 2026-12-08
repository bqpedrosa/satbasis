import { describe, expect, it } from "vitest";
import { env } from "../lib";
import {
  createRateLimiter,
  MAX_RATE_LIMIT_BUCKETS,
  type RateLimiter,
} from "./rate-limit";

const STARTED_AT = 1_767_225_600_000;

const windowMs = env.CHAIN_RATE_LIMIT_WINDOW_MS;

const createClock = () => {
  let at = STARTED_AT;

  return {
    advance: (ms: number) => {
      at += ms;
    },
    now: () => at,
  };
};

const createLimiter = (budget: number) => {
  const clock = createClock();

  return {
    clock,
    limiter: createRateLimiter({ budget, windowMs, now: clock.now }),
  };
};

const expectRefusal = (
  limiter: RateLimiter,
  key: string,
  retryAfterMs: number,
) => {
  expect(limiter.consume(key)).toEqual({
    allowed: false,
    retryAfterMs,
  });
};

describe("createRateLimiter", () => {
  it("allows a key until its budget is spent", () => {
    const { limiter } = createLimiter(3);

    expect(limiter.consume("a")).toEqual({ allowed: true });
    expect(limiter.consume("a")).toEqual({ allowed: true });
    expect(limiter.consume("a")).toEqual({ allowed: true });
    expectRefusal(limiter, "a", windowMs);
  });

  it("counts the wait down without restarting it on a refusal", () => {
    const { clock, limiter } = createLimiter(1);

    limiter.consume("a");
    expectRefusal(limiter, "a", windowMs);

    clock.advance(15_000);

    expectRefusal(limiter, "a", windowMs - 15_000);
  });

  it("opens a fresh window when the injected clock passes the window", () => {
    const { clock, limiter } = createLimiter(1);

    expect(limiter.consume("a")).toEqual({ allowed: true });
    expectRefusal(limiter, "a", windowMs);

    clock.advance(windowMs);

    expect(limiter.consume("a")).toEqual({ allowed: true });
  });

  it("counts one bucket per distinct key", () => {
    const { limiter } = createLimiter(1);

    limiter.consume("a");
    limiter.consume("b");
    limiter.consume("a");

    expect(limiter.bucketCount()).toBe(2);
  });

  it("reclaims a bucket whose window has elapsed without a restart", () => {
    const { clock, limiter } = createLimiter(1);

    limiter.consume("a");
    clock.advance(windowMs);
    limiter.consume("b");

    expect(limiter.bucketCount()).toBe(1);
    expect(limiter.consume("a")).toEqual({ allowed: true });
    expectRefusal(limiter, "a", windowMs);
  });

  it("keeps a bucket whose window outlasts another's", () => {
    const { clock, limiter } = createLimiter(2);

    limiter.consume("early");
    clock.advance(1_000);
    limiter.consume("late");
    clock.advance(windowMs - 1_000);
    limiter.consume("probe");

    expect(limiter.bucketCount()).toBe(2);
    expect(limiter.consume("late")).toEqual({ allowed: true });
    expectRefusal(limiter, "late", 1_000);
  });

  it("never holds more than the bound under a stream of distinct keys", () => {
    const { limiter } = createLimiter(1);

    expect(MAX_RATE_LIMIT_BUCKETS).toBe(10_000);

    for (let index = 0; index <= 10_000; index += 1) {
      limiter.consume(`client-${index}`);
    }

    expect(limiter.bucketCount()).toBe(10_000);
  });

  it("serves an arriving client at a full map and restarts the evicted client's window", () => {
    const { limiter } = createLimiter(2);

    for (let index = 0; index < MAX_RATE_LIMIT_BUCKETS; index += 1) {
      limiter.consume(`client-${index}`);
    }

    expect(limiter.consume("late-arrival")).toEqual({ allowed: true });
    expect(limiter.bucketCount()).toBe(MAX_RATE_LIMIT_BUCKETS);
    expect(limiter.consume("client-1")).toEqual({ allowed: true });
    expectRefusal(limiter, "client-1", windowMs);
    expect(limiter.consume("client-0")).toEqual({ allowed: true });
    expect(limiter.consume("client-0")).toEqual({ allowed: true });
  });
});
