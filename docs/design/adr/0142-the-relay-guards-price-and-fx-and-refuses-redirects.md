# ADR-0142: The relay guards price and FX, and refuses upstream redirects

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-30
- Issues: #18
- Adds to: ADR-0025 (its §"Allowlist, rate limit and origin check" gains price
  and FX as subjects of the origin check and the shared per-client budget, and
  its §"One port, three queries, one construction point" gains the redirect
  refusal; its bytes are not edited)
- Reads: ADR-0030 (chain status classification: `429` is rate-limited, `5xx` is
  upstream-error, every other non-2xx status is `refused`), ADR-0058 (transport
  failures map to the existing provider error on price and FX), ADR-0094 (the
  bounded limiter whose one instance is shared), ADR-0124 (the client-identifier
  derivation that keys the shared budget), `apps/api/src/lib/relay-guards.ts`,
  `apps/api/src/lib/upstream.ts`, `apps/api/src/app.ts`

## Context

ADR-0025 gave the chain-query relay a server-side `Origin` check and a
per-client in-memory rate limit, both running before validation and before any
outbound request. The price and FX routes reach upstream providers through the
same `requestUpstreamJson` requester but sat outside both guards, so a foreign
`Origin` was refused on `/api/v1/chain` and served on `/api/v1/price` and
`/api/v1/fx`, and one client's price, FX and chain traffic drew from separate
budgets (the latter two with no budget at all).

The shared requester also called `fetch(url, { signal })` with the platform
default redirect mode, so an upstream `3xx` was followed to its `Location`
target. That made a second outbound call for one query, contrary to ADR-0025's
"one outbound call per query", and let an upstream redirect the relay to a host
the operator did not configure.

## Decision

1. **Price and FX share the chain relay's origin check and rate-limit budget.**
   `createOriginGuard` and `createRateLimitGuard` move to
   `apps/api/src/lib/relay-guards.ts` and are exported from `lib`'s barrel.
   `apps/api/src/app.ts` composes them into one relay guard from the same
   `CORS_ORIGIN` and the same single `createRateLimiter` instance, and
   `createChainRoutes`, `createPriceRoutes` and `createFxRoutes` each mount it on
   `"*"` before query validation. A foreign `Origin` is `403 CHAIN_ORIGIN_FORBIDDEN`;
   a spent budget is `429 CHAIN_RATE_LIMITED` with `details.retryAfterMs`.
2. **Health stays free, and the upstream allowlist stays chain-only.**
   `/api/v1/health` remains outside both guards: it answers `200` without an
   `Origin` header and consumes none of the shared budget. The chain upstream
   allowlist is not extended to the price or FX providers.
3. **The shared outbound requester never follows redirects.**
   `requestUpstreamJson` calls `fetch(url, { signal, redirect: "manual" })`. A
   `3xx` response falls through the existing `!response.ok` branch as the
   existing `request` failure carrying its status, URL and `retryAfterMs`; no
   second outbound request is made to the `Location` target.
4. **Existing mappings and envelopes are reused.** Price and FX turn the
   `request` failure into `502 PRICE_PROVIDER_ERROR` / `502 FX_PROVIDER_ERROR`,
   with price's best-effort spot request keeping its existing failure-swallow
   behaviour. Chain classifies the `3xx` as `refused` and surfaces the
   endpoint's existing refusal code (`CHAIN_UTXO_LIMIT_EXCEEDED` on utxos,
   `CHAIN_HISTORY_LIMIT_EXCEEDED` on history, `CHAIN_UPSTREAM_ERROR` on
   tip/outspend/transaction). No new environment variable, error code or
   response shape is added, and no refusal envelope carries an upstream URL,
   redirect target or `Location` value.

## Consequences

- `apps/api/src/lib/relay-guards.ts` owns the two shared guards, and
  `apps/api/src/features/chain/chain.guards.ts` keeps only the upstream
  allowlist guard; `apps/api/src/app.ts` builds the one relay guard from
  `config.CORS_ORIGIN` and its one limiter and passes it to the chain, price and
  FX factories.
- The origin refusal and the shared budget are held by
  `apps/api/src/features/price/price.test.ts` and
  `apps/api/src/features/fx/fx.test.ts` ("rejects a request from a disallowed
  origin", "serves the configured origin and a request with no origin", "refuses
  a foreign origin before validating the query"), and by
  `apps/api/src/app.test.ts` ("shares one per-client budget across chain, price
  and FX", "leaves another client served after the shared budget is spent",
  "counts a request whose query fails validation against the shared budget").
  `apps/api/src/features/health/health.test.ts` holds "answers without an origin
  and leaves the query budget unspent for price/FX/chain".
- The redirect refusal is held by `apps/api/src/lib/upstream.test.ts` ("refuses
  an upstream redirect and reports its status"), by the price/FX provider
  failure cases ("maps a redirected historical provider request to a bad
  gateway", "keeps the series when the current price request is redirected",
  "maps a redirected upstream to a bad gateway") and by
  `apps/api/src/features/chain/chain.test.ts` ("reports a redirected upstream as
  a refusal"), which also asserts the envelope carries no redirect target or
  upstream host.
- ADR-0025's clauses on the origin check, per-client budget, bounded limiter
  (ADR-0094) and client identifier (ADR-0124) stand unchanged; this record
  extends their subjects rather than replacing them. ADR-0025's "one outbound
  call per query and no retry" clause was already overtaken by ADR-0079, and
  this record's redirect refusal makes no second outbound call.

## Non-goals

- Extending the chain upstream allowlist to the price and FX providers.
- Changing the web client's handling of these refusals: the existing codes and
  envelopes are reused.
- Retrying a redirect, following it, or adding new environment variables, error
  codes or response shapes.
