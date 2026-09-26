import { SUPPORTED_CURRENCIES } from "@zk-sats/core";
import { z } from "zod";

export const priceQuerySchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES).default("USD"),
});

export type PriceQuery = z.infer<typeof priceQuerySchema>;

export const priceSeriesResponseSchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES),
  points: z.array(
    z.object({
      timestamp: z.number(),
      price: z.number(),
    }),
  ),
});

export type PriceSeriesResponse = z.infer<typeof priceSeriesResponseSchema>;
