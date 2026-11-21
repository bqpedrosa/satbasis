import { createMiddleware } from "hono/factory";
import type { AppVariables } from "./types";

export const httpLoggerMiddleware = createMiddleware<{
  Variables: AppVariables;
}>(async (c, next) => {
  const start = performance.now();

  await next();

  const durationMs = Math.round((performance.now() - start) * 100) / 100;

  c.get("logger").info(
    {
      method: c.req.method,
      status: c.res.status,
      durationMs,
      clientId: c.get("clientId"),
    },
    "request completed",
  );
});
