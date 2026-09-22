import { Hono } from "hono";
import { cors } from "hono/cors";
import { healthRoutes } from "./features";
import { apiResponseError, env } from "./lib";

export const app = new Hono()
  .basePath("/api/v1")
  .use(cors({ origin: env.CORS_ORIGIN }))
  .route("/", healthRoutes)
  .notFound((c) =>
    c.json(
      apiResponseError("NOT_FOUND", `Route not found: ${c.req.path}`),
      404,
    ),
  )
  .onError((err, c) => {
    console.error("[api] unhandled error", err);
    return c.json(
      apiResponseError("INTERNAL_SERVER_ERROR", "An unexpected error occurred"),
      500,
    );
  });

export type AppType = typeof app;
