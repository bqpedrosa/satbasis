import { priceSeriesSchema, SUPPORTED_CURRENCIES } from "@satbasis/core";
import { z } from "zod";

export const priceQuerySchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES).default("USD"),
});

export type PriceQuery = z.infer<typeof priceQuerySchema>;

const priceSeriesResponseSchema = priceSeriesSchema.extend({
  spotTimestamp: z.number().int().nullable(),
});

export type PriceSeriesResponse = z.infer<typeof priceSeriesResponseSchema>;
