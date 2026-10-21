export type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; retryAfterMs: number };

export type RateLimiter = {
  consume: (key: string) => RateLimitDecision;
};

type Bucket = {
  count: number;
  windowStartedAt: number;
};

export const createRateLimiter = ({
  budget,
  windowMs,
}: {
  budget: number;
  windowMs: number;
}): RateLimiter => {
  const buckets = new Map<string, Bucket>();

  return {
    consume: (key) => {
      const now = Date.now();
      const bucket = buckets.get(key);

      if (bucket === undefined || now - bucket.windowStartedAt >= windowMs) {
        buckets.set(key, { count: 1, windowStartedAt: now });
        return { allowed: true };
      }

      if (bucket.count >= budget) {
        return {
          allowed: false,
          retryAfterMs: windowMs - (now - bucket.windowStartedAt),
        };
      }

      bucket.count += 1;
      return { allowed: true };
    },
  };
};
