import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { apiResponseError, apiResponseSuccess } from "../../lib";
import {
  type PortfolioSnapshotResponse,
  portfolioQuerySchema,
} from "./portfolio.schema";
import { fetchPortfolioSnapshot } from "./portfolio.service";

const validatePortfolioQuery = zValidator(
  "query",
  portfolioQuerySchema,
  (result, c) => {
    if (!result.success) {
      return c.json(
        apiResponseError("VALIDATION_ERROR", "Invalid portfolio query", {
          issues: result.error.issues,
        }),
        400,
      );
    }
  },
);

export const portfolioRoutes = new Hono().get(
  "/",
  validatePortfolioQuery,
  async (c) => {
    const { currency } = c.req.valid("query");
    const snapshot: PortfolioSnapshotResponse = await fetchPortfolioSnapshot(
      currency,
      c.req.raw.signal,
    );

    return c.json(apiResponseSuccess(snapshot), 200);
  },
);
