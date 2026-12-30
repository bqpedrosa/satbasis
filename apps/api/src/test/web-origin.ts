import { type Env, env } from "../lib";

export const WEB_ORIGIN = "http://localhost:3000";

export const setup = <App>(
  createApp: (options: { config: Env }) => App,
  overrides: Partial<Env> = {},
): App =>
  createApp({ config: { ...env, CORS_ORIGIN: WEB_ORIGIN, ...overrides } });
