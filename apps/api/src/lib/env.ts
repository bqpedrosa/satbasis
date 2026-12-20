import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  HOST: z.string().min(1).optional(),
  PORT: z.coerce.number().default(4000),
  CORS_ORIGIN: z.url().default("http://localhost:3000"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),
  PRICE_PROVIDER_BASE_URL: z.url().default("https://mempool.space"),
  FX_PROVIDER_BASE_URL: z.url().default("https://api.frankfurter.dev/v1"),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().nonnegative().default(0),
  CHAIN_UPSTREAM_BASE_URL: z.url().default("https://mempool.space"),
  CHAIN_UPSTREAM_ALLOWED_HOSTS: z.string().default("mempool.space"),
  CHAIN_RATE_LIMIT_BUDGET: z.coerce.number().int().positive().default(120),
  CHAIN_RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(60_000),
  CHAIN_UPSTREAM_TIMEOUT_MS: z.coerce.number().int().positive().default(5_000),
  CHAIN_HISTORY_PAGE_BOUND: z.coerce.number().int().positive().default(5),
  CHAIN_UPSTREAM_RETRY_AFTER_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(2_000),
});

export type Env = z.infer<typeof envSchema>;

export const env = envSchema.parse(process.env);
