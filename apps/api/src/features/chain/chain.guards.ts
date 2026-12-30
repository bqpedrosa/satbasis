import { createMiddleware } from "hono/factory";
import { type AppVariables, ChainUpstreamNotAllowedError } from "../../lib";
import { type ChainConfig, isUpstreamAllowed } from "./chain.config";

export const createUpstreamAllowlistGuard = (config: ChainConfig) =>
  createMiddleware<{ Variables: AppVariables }>(async (_c, next) => {
    if (!isUpstreamAllowed(config)) {
      throw new ChainUpstreamNotAllowedError(
        "The configured chain upstream is not allowed",
      );
    }

    await next();
  });
