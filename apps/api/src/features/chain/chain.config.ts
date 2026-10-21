import type { Env } from "../../lib";

export type ChainConfig = {
  upstreamBaseUrl: string;
  allowedHosts: string[];
  timeoutMs: number;
  webOrigin: string;
};

export const createChainConfig = (env: Env): ChainConfig => ({
  upstreamBaseUrl: env.CHAIN_UPSTREAM_BASE_URL,
  allowedHosts: env.CHAIN_UPSTREAM_ALLOWED_HOSTS.split(",")
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host.length > 0),
  timeoutMs: env.CHAIN_UPSTREAM_TIMEOUT_MS,
  webOrigin: env.CORS_ORIGIN,
});

export const isUpstreamAllowed = (config: ChainConfig): boolean =>
  config.allowedHosts.includes(
    new URL(config.upstreamBaseUrl).hostname.toLowerCase(),
  );
