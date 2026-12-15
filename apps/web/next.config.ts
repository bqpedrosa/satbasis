import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  reactCompiler: true,
  transpilePackages: ["@zk-sats/core"],
  turbopack: {
    resolveAlias: { "msw/browser": "./node_modules/msw/lib/browser/index.js" },
  },
};

export default withNextIntl(nextConfig);
