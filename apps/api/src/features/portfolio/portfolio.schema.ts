import {
  PORTFOLIO_BUCKET_KINDS,
  PORTFOLIO_WARNING_KINDS,
  SUPPORTED_CURRENCIES,
} from "@zk-sats/core";
import { z } from "zod";

export const portfolioQuerySchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES).default("USD"),
});

export type PortfolioQuery = z.infer<typeof portfolioQuerySchema>;

export const portfolioSnapshotResponseSchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES),
  sats: z.number(),
  costBasisMinor: z.number(),
  points: z.array(
    z.object({
      timestamp: z.number(),
      valueMinor: z.number(),
    }),
  ),
  breakdown: z.array(
    z.object({
      sourceId: z.string().nullable(),
      label: z.string().nullable(),
      kind: z.enum(PORTFOLIO_BUCKET_KINDS),
      sats: z.number(),
      valueMinor: z.number(),
    }),
  ),
  warnings: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(PORTFOLIO_WARNING_KINDS),
      sourceId: z.string().nullable(),
      label: z.string().nullable(),
      count: z.number().nullable(),
    }),
  ),
});

export type PortfolioSnapshotResponse = z.infer<
  typeof portfolioSnapshotResponseSchema
>;
