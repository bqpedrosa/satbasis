import type { Env } from "../../lib";

export type ChainConfig = {
  upstreamBaseUrl: string;
  allowedHosts: string[];
  historyPageBound: number;
  timeoutMs: number;
  upstreamRetryAfterMs: number;
  webOrigin: string;
};

export const createChainConfig = (env: Env): ChainConfig => ({
  upstreamBaseUrl: env.CHAIN_UPSTREAM_BASE_URL,
  allowedHosts: env.CHAIN_UPSTREAM_ALLOWED_HOSTS.split(",")
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host.length > 0),
  historyPageBound: env.CHAIN_HISTORY_PAGE_BOUND,
  timeoutMs: env.CHAIN_UPSTREAM_TIMEOUT_MS,
  upstreamRetryAfterMs: env.CHAIN_UPSTREAM_RETRY_AFTER_MS,
  webOrigin: env.CORS_ORIGIN,
});

export const isUpstreamAllowed = (config: ChainConfig): boolean =>
  config.allowedHosts.includes(
    new URL(config.upstreamBaseUrl).hostname.toLowerCase(),
  );
