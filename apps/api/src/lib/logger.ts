import pino from "pino";
import { env } from "./env";

const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "*.apiKey",
  "*.apiSecret",
  "*.passphrase",
  "*.password",
  "*.secret",
  "*.token",
];

export const createLogger = (destination?: pino.DestinationStream): Logger =>
  pino(
    {
      name: "zk-sats-api",
      level: env.LOG_LEVEL,
      redact: { paths: REDACT_PATHS, censor: "[REDACTED]" },
    },
    destination,
  );

export type Logger = pino.Logger;

export const logger = createLogger();
