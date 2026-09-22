import { serve } from "@hono/node-server";
import { app } from "./app";
import { env, logger } from "./lib";

const { PORT } = env;

serve(
  {
    fetch: app.fetch,
    port: PORT,
  },
  (info) => {
    logger.info({ port: info.port }, "api listening");
  },
);
