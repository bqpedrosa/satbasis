import { createMiddleware } from "hono/factory";
import type { AppVariables } from "./types";

export const httpLoggerMiddleware = createMiddleware<{
  Variables: AppVariables;
}>(async (c, next) => {
  const start = performance.now();

  await next();

  const durationMs = Math.round((performance.now() - start) * 100) / 100;
  const { pathname } = new URL(c.req.url);

  c.get("logger").info(
    {
      method: c.req.method,
      path: pathname,
      status: c.res.status,
      durationMs,
    },
    "request completed",
  );
});
