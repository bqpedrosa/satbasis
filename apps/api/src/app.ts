import { Hono } from "hono";
import { cors } from "hono/cors";
import {
  createChainConfig,
  createChainRoutes,
  createFxRoutes,
  createPriceRoutes,
  healthRoutes,
} from "./features";
import {
  AppError,
  type AppVariables,
  apiResponseError,
  createClientIdentifierMiddleware,
  createOriginGuard,
  createRateLimiter,
  createRateLimitGuard,
  createRelayGuard,
  createRequestIdMiddleware,
  type Env,
  env,
  httpLoggerMiddleware,
  type Logger,
  logger,
} from "./lib";

type AppOptions = {
  config?: Env;
  appLogger?: Logger;
};

export const createApp = ({
  config = env,
  appLogger = logger,
}: AppOptions = {}) => {
  const limiter = createRateLimiter({
    budget: config.CHAIN_RATE_LIMIT_BUDGET,
    windowMs: config.CHAIN_RATE_LIMIT_WINDOW_MS,
  });
  const relayGuard = createRelayGuard(
    createOriginGuard(config.CORS_ORIGIN),
    createRateLimitGuard(limiter),
  );

  return new Hono<{ Variables: AppVariables }>()
    .basePath("/api/v1")
    .use(createRequestIdMiddleware(appLogger))
    .use(
      createClientIdentifierMiddleware({
        trustedProxyHops: config.TRUSTED_PROXY_HOPS,
      }),
    )
    .use(httpLoggerMiddleware)
    .use(cors({ origin: config.CORS_ORIGIN }))
    .route("/", healthRoutes)
    .route("/price", createPriceRoutes(relayGuard))
    .route("/fx", createFxRoutes(relayGuard))
    .route("/chain", createChainRoutes(createChainConfig(config), relayGuard))
    .notFound((c) =>
      c.json(
        apiResponseError("NOT_FOUND", `Route not found: ${c.req.path}`),
        404,
      ),
    )
    .onError((err, c) => {
      if (err instanceof AppError) {
        return c.json(
          apiResponseError(err.code, err.message, err.details),
          err.status,
        );
      }

      c.get("logger").error({ err }, "unhandled error");
      return c.json(
        apiResponseError(
          "INTERNAL_SERVER_ERROR",
          "An unexpected error occurred",
        ),
        500,
      );
    });
};

export const app = createApp();

export type AppType = typeof app;
