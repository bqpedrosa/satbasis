import { serve } from "@hono/node-server";
import { app } from "./app";
import { env, logger } from "./lib";

const { HOST, PORT } = env;

serve(
  {
    fetch: app.fetch,
    hostname: HOST,
    port: PORT,
  },
  (info) => {
    logger.info({ port: info.port }, "api listening");
  },
);
