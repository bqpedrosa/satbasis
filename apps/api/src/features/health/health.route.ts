import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { apiResponseError, apiResponseSuccess } from "../../lib";
import { type HealthResponse, healthQuerySchema } from "./health.schema";

export const healthRoutes = new Hono().get(
  "/health",
  zValidator("query", healthQuerySchema, (result, c) => {
    if (!result.success) {
      return c.json(
        apiResponseError("VALIDATION_ERROR", "Invalid health query", {
          issues: result.error.issues,
        }),
        400,
      );
    }
  }),
  (c) => {
    const { verbose } = c.req.valid("query");

    const status: HealthResponse = {
      status: "ok",
      service: "satbasis-api",
      timestamp: new Date().toISOString(),
      version: verbose ? "0.1.0" : "",
    };

    return c.json(apiResponseSuccess(status), 200);
  },
);
