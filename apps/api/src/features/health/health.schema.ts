import { z } from "zod";

export const healthQuerySchema = z.object({
  verbose: z.stringbool().default(false),
});

export type HealthQuery = z.infer<typeof healthQuerySchema>;

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.string(),
  timestamp: z.iso.datetime(),
  version: z.string(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
