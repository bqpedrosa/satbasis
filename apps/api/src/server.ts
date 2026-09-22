import { serve } from "@hono/node-server";
import { app } from "./app";
import { env } from "./lib";

const { PORT } = env;

serve(
  {
    fetch: app.fetch,
    port: PORT,
  },
  (info) => {
    console.log(`[api] listening on http://localhost:${info.port}`);
  },
);
