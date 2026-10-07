import { portfolioSnapshotSchema, SUPPORTED_CURRENCIES } from "@zk-sats/core";
import { z } from "zod";

export const portfolioQuerySchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES).default("USD"),
});

export type PortfolioQuery = z.infer<typeof portfolioQuerySchema>;

export const portfolioSnapshotResponseSchema = portfolioSnapshotSchema;

export type PortfolioSnapshotResponse = z.infer<
  typeof portfolioSnapshotResponseSchema
>;
