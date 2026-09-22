import { Hono } from "hono";
import { cors } from "hono/cors";
import { healthRoutes } from "./features";
import {
  type AppVariables,
  apiResponseError,
  env,
  httpLoggerMiddleware,
  requestIdMiddleware,
} from "./lib";

export const app = new Hono<{ Variables: AppVariables }>()
  .basePath("/api/v1")
  .use(requestIdMiddleware)
  .use(httpLoggerMiddleware)
  .use(cors({ origin: env.CORS_ORIGIN }))
  .route("/", healthRoutes)
  .notFound((c) =>
    c.json(
      apiResponseError("NOT_FOUND", `Route not found: ${c.req.path}`),
      404,
    ),
  )
  .onError((err, c) => {
    c.get("logger").error({ err }, "unhandled error");
    return c.json(
      apiResponseError("INTERNAL_SERVER_ERROR", "An unexpected error occurred"),
      500,
    );
  });

export type AppType = typeof app;
