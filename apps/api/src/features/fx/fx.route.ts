import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { apiResponseError, apiResponseSuccess } from "../../lib";
import {
  type FxQuery,
  type FxSeriesResponse,
  fxQuerySchema,
} from "./fx.schema";
import { fetchFxSeries } from "./fx.service";

const validateFxQuery = zValidator("query", fxQuerySchema, (result, c) => {
  if (!result.success) {
    return c.json(
      apiResponseError("VALIDATION_ERROR", "Invalid FX query", {
        issues: result.error.issues,
      }),
      400,
    );
  }
});

export const fxRoutes = new Hono().get(
  "/series",
  validateFxQuery,
  async (c) => {
    const query: FxQuery = c.req.valid("query");
    const series: FxSeriesResponse = await fetchFxSeries(
      query,
      c.req.raw.signal,
    );

    return c.json(apiResponseSuccess(series), 200);
  },
);
