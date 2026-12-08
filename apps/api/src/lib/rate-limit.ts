type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; retryAfterMs: number };

export type RateLimiter = {
  bucketCount: () => number;
  consume: (key: string) => RateLimitDecision;
};

type Bucket = {
  count: number;
  windowStartedAt: number;
};

export const MAX_RATE_LIMIT_BUCKETS = 10_000;

export const createRateLimiter = ({
  budget,
  windowMs,
  now = () => Date.now(),
}: {
  budget: number;
  windowMs: number;
  now?: () => number;
}): RateLimiter => {
  const buckets = new Map<string, Bucket>();

  const reclaimExpired = (at: number) => {
    for (const [key, bucket] of buckets) {
      if (at - bucket.windowStartedAt < windowMs) {
        return;
      }

      buckets.delete(key);
    }
  };

  const evictOldest = () => {
    const [oldestKey] = buckets.keys();
    buckets.delete(oldestKey);
  };

  return {
    bucketCount: () => buckets.size,
    consume: (key) => {
      const at = now();
      reclaimExpired(at);

      const bucket = buckets.get(key);

      if (bucket === undefined) {
        if (buckets.size === MAX_RATE_LIMIT_BUCKETS) {
          evictOldest();
        }

        buckets.set(key, { count: 1, windowStartedAt: at });
        return { allowed: true };
      }

      if (bucket.count >= budget) {
        return {
          allowed: false,
          retryAfterMs: windowMs - (at - bucket.windowStartedAt),
        };
      }

      bucket.count += 1;
      return { allowed: true };
    },
  };
};
