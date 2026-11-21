import { createMiddleware } from "hono/factory";
import {
  type AppVariables,
  ChainOriginForbiddenError,
  ChainRateLimitedError,
  ChainUpstreamNotAllowedError,
  type RateLimiter,
} from "../../lib";
import { type ChainConfig, isUpstreamAllowed } from "./chain.config";

export const createOriginGuard = (webOrigin: string) =>
  createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const origin = c.req.header("origin");

    if (origin !== undefined && origin !== webOrigin) {
      throw new ChainOriginForbiddenError("Request origin is not allowed");
    }

    await next();
  });

export const createUpstreamAllowlistGuard = (config: ChainConfig) =>
  createMiddleware<{ Variables: AppVariables }>(async (_c, next) => {
    if (!isUpstreamAllowed(config)) {
      throw new ChainUpstreamNotAllowedError(
        "The configured chain upstream is not allowed",
      );
    }

    await next();
  });

export const createRateLimitGuard = (limiter: RateLimiter) =>
  createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const decision = limiter.consume(c.get("clientId"));

    if (!decision.allowed) {
      throw new ChainRateLimitedError("Too many chain requests", {
        retryAfterMs: decision.retryAfterMs,
      });
    }

    await next();
  });
