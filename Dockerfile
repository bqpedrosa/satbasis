# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS base

ENV NEXT_TELEMETRY_DISABLED=1
ENV TURBO_TELEMETRY_DISABLED=1

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git \
  && rm -rf /var/lib/apt/lists/*

RUN npm install --global pnpm@12.31.0

WORKDIR /app

FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY apps/api/package.json apps/api/package.json
COPY packages/core/package.json packages/core/package.json
COPY scripts/prune-image-manifests.mjs scripts/prune-image-manifests.mjs

# Drop the private dev-only observe plugin from this stage's manifest copies so
# the image build fetches no private git dependency and needs no credentials
# (docs/design/adr/0126).
RUN node scripts/prune-image-manifests.mjs . \
  && pnpm install --frozen-lockfile --filter @satbasis/web... --filter @satbasis/api...

FROM deps AS build

COPY . .

# COPY . . restores the unpruned tracked root manifests, so prune them again
# before pnpm's pre-run dependency check sees them (docs/design/adr/0126).
RUN node scripts/prune-image-manifests.mjs . \
  && pnpm --filter @satbasis/web build

RUN node --input-type=module -e 'import { createRequire } from "node:module"; import { realpathSync } from "node:fs"; const require = createRequire(realpathSync("apps/api/node_modules/tsx/package.json")); const { build } = await import(require.resolve("esbuild")); await build({ entryPoints: ["apps/api/src/server.ts"], bundle: true, platform: "node", format: "esm", target: "node24", outfile: "apps/api/dist/server.mjs", banner: { js: `import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);` } });'

FROM node:24-bookworm-slim AS runtime

ENV NODE_ENV=production \
  HOST=127.0.0.1 \
  HOSTNAME=127.0.0.1 \
  TRUSTED_PROXY_HOPS=1 \
  CORS_ORIGIN=http://localhost:8080

RUN groupadd --system --gid 1001 satbasis \
  && useradd --system --uid 1001 --gid satbasis --home-dir /app --shell /usr/sbin/nologin satbasis

WORKDIR /app

COPY --from=build --chown=satbasis:satbasis /app/apps/web/.next/standalone ./
COPY --from=build --chown=satbasis:satbasis /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=satbasis:satbasis /app/apps/web/public ./apps/web/public
COPY --from=build --chown=satbasis:satbasis /app/apps/api/dist/server.mjs ./api/server.mjs
COPY --chown=satbasis:satbasis docker/proxy.mjs docker/entrypoint.sh ./docker/

RUN chmod +x ./docker/entrypoint.sh

USER satbasis

EXPOSE 8080

STOPSIGNAL SIGTERM

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e 'Promise.all(["http://127.0.0.1:8080/", "http://127.0.0.1:8080/api/v1/health"].map((url) => fetch(url).then((response) => { if (response.status !== 200) process.exit(1); }))).then(() => process.exit(0)).catch(() => process.exit(1));'

ENTRYPOINT ["/app/docker/entrypoint.sh"]
