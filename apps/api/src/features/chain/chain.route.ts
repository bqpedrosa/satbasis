import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  apiResponseError,
  apiResponseSuccess,
  type RateLimiter,
} from "../../lib";
import type { ChainConfig } from "./chain.config";
import {
  createOriginGuard,
  createRateLimitGuard,
  createUpstreamAllowlistGuard,
} from "./chain.guards";
import { createChainPort } from "./chain.port";
import {
  type ChainHistoryResponse,
  type ChainTipResponse,
  type ChainUtxosResponse,
  chainQuerySchema,
  chainTipQuerySchema,
} from "./chain.schema";
import {
  fetchChainHistory,
  fetchChainTip,
  fetchChainUtxos,
} from "./chain.service";

const validateChainQuery = zValidator(
  "query",
  chainQuerySchema,
  (result, c) => {
    if (!result.success) {
      return c.json(
        apiResponseError("VALIDATION_ERROR", "Invalid chain query", {
          issues: result.error.issues,
        }),
        400,
      );
    }
  },
);

const validateTipQuery = zValidator(
  "query",
  chainTipQuerySchema,
  (result, c) => {
    if (!result.success) {
      return c.json(
        apiResponseError("VALIDATION_ERROR", "Invalid chain tip query", {
          issues: result.error.issues,
        }),
        400,
      );
    }
  },
);

export const createChainRoutes = (
  config: ChainConfig,
  limiter: RateLimiter,
) => {
  const port = createChainPort(config);

  return new Hono()
    .use("*", createOriginGuard(config.webOrigin))
    .use("*", createRateLimitGuard(limiter))
    .use("*", createUpstreamAllowlistGuard(config))
    .get("/utxos", validateChainQuery, async (c) => {
      const { address } = c.req.valid("query");
      const utxos: ChainUtxosResponse = await fetchChainUtxos(port, address);

      return c.json(apiResponseSuccess(utxos), 200);
    })
    .get("/history", validateChainQuery, async (c) => {
      const { address } = c.req.valid("query");
      const history: ChainHistoryResponse = await fetchChainHistory(
        port,
        address,
      );

      return c.json(apiResponseSuccess(history), 200);
    })
    .get("/tip", validateTipQuery, async (c) => {
      const tip: ChainTipResponse = await fetchChainTip(port);

      return c.json(apiResponseSuccess(tip), 200);
    });
};
