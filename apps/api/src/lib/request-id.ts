import { randomUUID } from "node:crypto";
import { createMiddleware } from "hono/factory";
import type { Logger } from "./logger";
import type { AppVariables } from "./types";

const MAX_REQUEST_ID_LENGTH = 128;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]+$/;

export const createRequestIdMiddleware = (appLogger: Logger) =>
  createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const incoming = c.req.header("x-request-id")?.trim();
    const id =
      incoming &&
      incoming.length <= MAX_REQUEST_ID_LENGTH &&
      REQUEST_ID_PATTERN.test(incoming)
        ? incoming
        : randomUUID();

    c.set("requestId", id);
    c.set("logger", appLogger.child({ requestId: id }));
    c.header("x-request-id", id);

    await next();
  });
