import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PORT: z.coerce.number().default(4000),
  CORS_ORIGIN: z.url().default("http://localhost:3000"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),
  PRICE_PROVIDER_BASE_URL: z.url().default("https://mempool.space"),
});

export type Env = z.infer<typeof envSchema>;

export const env = envSchema.parse(process.env);
