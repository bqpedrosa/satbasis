# ADR-0124: One image, one published port and one trusted proxy hop

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-20
- Issues: #735
- Reads: ADR-0025 (the relay's allowlist, rate limit, origin check and client
  identifier), ADR-0094 (the bounded rate-limit buckets and why a client must
  not vary the forwarded entry behind a trusted proxy), ADR-0059 and ADR-0065
  (the one per-request CSP and `SECURITY_HEADERS` a document response carries),
  ADR-0123 (the same-origin `/api` transport and static Deployment copy), #731
  and #732 (the deployment epic and the image shape), `CONTRIBUTING.md` §7.6,
  `apps/api/src/lib/env.ts`, `apps/api/src/server.ts`,
  `apps/api/src/lib/client-identifier.ts`, `apps/web/next.config.ts`

## Context

zk-sats ships a Next.js web app and a Hono relay as two workspace packages, and
ADR-0123 made the browser ask the relay at `/api` on the document's own origin.
A self-hosted deployment still needs a container that serves both from one
published port without exposing the relay's internal listener, while keeping the
relay's origin check, allowlist, rate limit and `TRUSTED_PROXY_HOPS` semantics
intact (`CONTRIBUTING.md` §5.4 and §7.6, ADR-0025, ADR-0094).

The relay's process and environment-schema default for `TRUSTED_PROXY_HOPS` is
`0`: with no proxy it keys on the peer socket address and ignores
`x-forwarded-for`. The image puts one proxy hop in front of the relay, so the
image, not the relay schema, supplies the hop count while leaving it
overridable for a deployment behind an external load balancer.

## Decision

1. **One image and one published port.** The multi-stage `Dockerfile` builds the
   Next.js standalone output (`output: "standalone"` in
   `apps/web/next.config.ts`) and bundles the relay with the already-locked
   esbuild in the build stage. The runtime stage runs as a non-root user, holds
   no volume, no writable persisted state and no relay state, keeps all
   configuration environment-only, and exposes only port `8080`.
2. **The in-image proxy owns port `8080`.** `docker/proxy.mjs` uses Node
   built-ins only, routes `/api/*` (and `/api`) to the relay on
   `127.0.0.1:4000` and every other path to the web app on `127.0.0.1:3000`,
   preserves path and query, streams bodies, and appends the connecting peer to
   the right of any client-supplied `X-Forwarded-For` entries. Response headers
   pass through untouched, so the per-request CSP and `SECURITY_HEADERS` from
   `apps/web/src/proxy.ts` reach the browser once per document with neither a
   stripped nor a second policy.
3. **The relay listens on loopback only.** `apps/api/src/lib/env.ts` gains an
   optional `HOST` (unset by default, so development and tests keep the
   existing bind) and `apps/api/src/server.ts` passes it to `serve`. The image
   sets `HOST=127.0.0.1`, and the relay's port is never published or exposed.
4. **The image trusts one hop; the operator may override it.** The Dockerfile
   bakes `ENV TRUSTED_PROXY_HOPS=1` with no entrypoint override, so
   `docker run -e TRUSTED_PROXY_HOPS=2` (for example behind an external cloud
   load balancer) still wins while the relay schema's own default stays `0`.
   At one hop the relay picks the rightmost `X-Forwarded-For` entry, which the
   in-image proxy appended, so spoofed entries on the left cannot choose the
   client's rate-limit bucket (ADR-0025 §"The client identifier", ADR-0094).
5. **The entrypoint supervises the container.** `docker/entrypoint.sh` starts
   the proxy, the web app and the relay as the non-root user, restarts a child
   that exits unexpectedly, and forwards SIGTERM/SIGINT to stop them together
   and exit. The `HEALTHCHECK` probes both `http://127.0.0.1:8080/` and
   `http://127.0.0.1:8080/api/v1/health` and fails when either fails.
6. **Compose runs the published image first and builds as fallback.**
   `compose.yaml` references the GHCR image by default with `pull_policy:
   missing`, carries a `build:` fallback from the repository root, publishes
   only port `8080`, and passes operator environment variables through without
   overriding the image's baked defaults or bypassing the relay's loopback
   binding.
7. **No product contract moves.** No schema version, Dexie store, backup-format
   member or stored shape, relay route contract, upstream default or
   browser-visible deployment configuration is added or changed.

## Consequences

- **The topology is held by files a fresh checkout carries.** `Dockerfile`,
  `.dockerignore`, `docker/proxy.mjs`, `docker/entrypoint.sh` and `compose.yaml`
  state the one published port, the `/api/*` and web routing, the loopback
  relay bind, the non-root runtime, the supervisor and healthcheck, and the
  compose image-default/build-fallback split; `apps/web/next.config.ts` turns on
  standalone output and `apps/api/src/server.ts` passes the optional `HOST`.
- **The relay's trusted-hop seam stays green under unit tests.**
  `apps/api/src/lib/env.test.ts`'s "leaves the relay bind host unset unless HOST
  is configured" holds the new optional host, while the existing
  `apps/api/src/lib/env.test.ts` trusted-hop cases,
  `apps/api/src/lib/client-identifier.test.ts` (peer default, one-hop,
  N-th-from-right, trimming and fallback),
  `apps/api/src/features/chain/chain.test.ts` (shared budget across spoofable
  forwarded headers and behind trusted proxies, origin refusal, rate-limit code
  and countdown) and `apps/api/src/app.test.ts` hold the process semantics.
- **The container smoke runs as its own CI job.** `scripts/image-smoke.sh`
  builds and runs the image, probes the page and `/api/v1/health` for 200,
  checks the relay's internal port is not published or reachable from the host,
  and proves a spoofed `X-Forwarded-For` cannot earn a fresh bucket after the
  chain rate-limit budget is spent. `.github/workflows/ci.yml` runs it in a
  separate `image` job, not inside `scripts/factory-verify.sh` or `pnpm
  verify`.
- **The CSP and security headers pass through untouched.** `docker/proxy.mjs`
  copies the web app's response headers unchanged; `apps/web/src/lib/csp.test.ts`
  and `apps/web/src/proxy.test.ts` keep the one-policy and `SECURITY_HEADERS`
  contract fixed by ADR-0059 and ADR-0065.
- **Image publishing and the split-origin runtime seam stay out of this
  record.** Publishing the image to GHCR and the README self-hosting quickstart
  belong to #736; the runtime split-origin relay-origin seam belongs to #737.

## Non-goals

- Publishing the image and documenting a self-hosting quickstart (#736).
- Reintroducing a configurable split-origin relay URL in the browser (#737).
- A hosted instance, shared or persisted rate-limit state across replicas, a
  bundled Esplora node in compose, or naming a hosting provider (#732's
  out-of-scope decisions).
- The container smoke stays a separate script and CI job, outside
  `pnpm verify` and `scripts/factory-verify.sh` (#732).
