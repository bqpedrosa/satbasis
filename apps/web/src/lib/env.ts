import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  NEXT_PUBLIC_API_MOCKING: z.enum(["enabled", "disabled"]).default("disabled"),
  NEXT_PUBLIC_API_URL: z.url().default("http://localhost:4000"),
});

export type Env = z.infer<typeof envSchema>;

type EnvInput = Record<keyof Env, string | undefined>;

export const env = envSchema.parse({
  NODE_ENV: process.env.NODE_ENV,
  NEXT_PUBLIC_API_MOCKING: process.env.NEXT_PUBLIC_API_MOCKING,
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
} satisfies EnvInput);
