import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  apiResponseError,
  apiResponseSuccess,
  type RelayGuard,
} from "../../lib";
import { type PriceSeriesResponse, priceQuerySchema } from "./price.schema";
import { fetchPriceSeries } from "./price.service";

const validatePriceQuery = zValidator(
  "query",
  priceQuerySchema,
  (result, c) => {
    if (!result.success) {
      return c.json(
        apiResponseError("VALIDATION_ERROR", "Invalid price query", {
          issues: result.error.issues,
        }),
        400,
      );
    }
  },
);

export const createPriceRoutes = (guard: RelayGuard) =>
  new Hono().use("*", guard).get("/series", validatePriceQuery, async (c) => {
    const { currency } = c.req.valid("query");
    const series: PriceSeriesResponse = await fetchPriceSeries(
      currency,
      c.req.raw.signal,
    );

    return c.json(apiResponseSuccess(series), 200);
  });
