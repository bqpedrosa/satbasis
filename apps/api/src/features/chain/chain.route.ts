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
  type ChainOutspendResponse,
  type ChainTipResponse,
  type ChainTransactionResponse,
  type ChainUtxosResponse,
  chainHistoryQuerySchema,
  chainOutspendQuerySchema,
  chainQuerySchema,
  chainTipQuerySchema,
  chainTransactionQuerySchema,
} from "./chain.schema";
import {
  fetchChainHistory,
  fetchChainOutspend,
  fetchChainTip,
  fetchChainTransaction,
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

const validateHistoryQuery = zValidator(
  "query",
  chainHistoryQuerySchema,
  (result, c) => {
    if (!result.success) {
      return c.json(
        apiResponseError("VALIDATION_ERROR", "Invalid chain history query", {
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

const validateOutspendQuery = zValidator(
  "query",
  chainOutspendQuerySchema,
  (result, c) => {
    if (!result.success) {
      return c.json(
        apiResponseError("VALIDATION_ERROR", "Invalid chain outspend query", {
          issues: result.error.issues,
        }),
        400,
      );
    }
  },
);

const validateTransactionQuery = zValidator(
  "query",
  chainTransactionQuerySchema,
  (result, c) => {
    if (!result.success) {
      return c.json(
        apiResponseError(
          "VALIDATION_ERROR",
          "Invalid chain transaction query",
          { issues: result.error.issues },
        ),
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
    .get("/history", validateHistoryQuery, async (c) => {
      const { address, afterTxid } = c.req.valid("query");
      const history: ChainHistoryResponse = await fetchChainHistory(
        port,
        address,
        afterTxid,
      );

      return c.json(apiResponseSuccess(history), 200);
    })
    .get("/tip", validateTipQuery, async (c) => {
      const tip: ChainTipResponse = await fetchChainTip(port);

      return c.json(apiResponseSuccess(tip), 200);
    })
    .get("/outspend", validateOutspendQuery, async (c) => {
      const { txid, vout } = c.req.valid("query");
      const outspend: ChainOutspendResponse = await fetchChainOutspend(
        port,
        txid,
        vout,
      );

      return c.json(apiResponseSuccess(outspend), 200);
    })
    .get("/transaction", validateTransactionQuery, async (c) => {
      const { txid } = c.req.valid("query");
      const transaction: ChainTransactionResponse = await fetchChainTransaction(
        port,
        txid,
      );

      return c.json(apiResponseSuccess(transaction), 200);
    });
};
