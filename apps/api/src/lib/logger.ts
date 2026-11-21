import pino from "pino";
import { env } from "./env";

export const logger = pino({
  name: "zk-sats-api",
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "*.apiKey",
      "*.apiSecret",
      "*.passphrase",
      "*.password",
      "*.secret",
      "*.token",
    ],
    censor: "[REDACTED]",
  },
});

export type Logger = typeof logger;
