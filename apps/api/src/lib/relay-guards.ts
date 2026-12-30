import { createMiddleware } from "hono/factory";
import { ChainOriginForbiddenError, ChainRateLimitedError } from "./errors";
import type { RateLimiter } from "./rate-limit";
import type { AppVariables } from "./types";

export const createOriginGuard = (webOrigin: string) =>
  createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const origin = c.req.header("origin");

    if (origin !== undefined && origin !== webOrigin) {
      throw new ChainOriginForbiddenError("Request origin is not allowed");
    }

    await next();
  });

export const createRateLimitGuard = (limiter: RateLimiter) =>
  createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const decision = limiter.consume(c.get("clientId"));

    if (!decision.allowed) {
      throw new ChainRateLimitedError("Too many relay requests", {
        retryAfterMs: decision.retryAfterMs,
      });
    }

    await next();
  });

export const createRelayGuard = (
  originGuard: ReturnType<typeof createOriginGuard>,
  rateLimitGuard: ReturnType<typeof createRateLimitGuard>,
) =>
  createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    await originGuard(c, async () => {
      await rateLimitGuard(c, next);
    });
  });

export type RelayGuard = ReturnType<typeof createRelayGuard>;
