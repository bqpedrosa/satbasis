# ADR-0058: A rejected request is not a payload

- Status: Accepted
- Date: 2026-11-18
- Issues: #190
- Adds to: ADR-0025 (its §"The upstream's limits are codes, not empty
  results" table gains one row; its bytes are not edited)
- Reads: ADR-0029 and ADR-0030 (the rate-limit row and the upstream `429`'s own
  wait are untouched), ADR-0043, ADR-0053, ADR-0055 and ADR-0056 (the
  append-only shape: a new record that names the clause it supplies, quoted, and
  leaves the accepted record's bytes standing)

## Context

ADR-0025's table gives every refusal its own code, and its `invalid-payload` row
names one cause: "The body was truncated, unparseable, or of the wrong shape".
`apps/api/src/lib/upstream.ts`'s `requestUpstreamJson` awaited `fetch` with no
`catch`, so a request the upstream never answered — a DNS failure, a refused
connection, a TLS handshake error — arrived at the Esplora adapter's `catch` in
`requestJson` (`apps/api/src/features/chain/chain.esplora-adapter.ts`) beside a
`response.json()` throw, and that `catch`'s only branch is abort-or-
`invalid-payload`. An unreachable upstream therefore answered
`CHAIN_UPSTREAM_INVALID_PAYLOAD` (502) with the copy "Chain upstream returned an
unexpected payload": a payload the relay never received, and a message that sends
an operator triaging the 502 to inspect payload shape and schema when the cause
is connectivity. A caller cannot tell the two apart, because the code does not.

No earlier criterion covered the case — #180's C13 and C14 cover an upstream 5xx,
a timeout, and a truncated or unparseable body — which is why two review readings
of #180 recorded it as an observation rather than a finding.

The same requester has a second consumer.
`apps/api/src/features/price/price.service.ts` reaches the price provider through
`requestUpstreamJson`, and a rejected `fetch` there escaped `fetchPriceSeries` and
became a `500 INTERNAL_SERVER_ERROR` at `app.onError`, which §6.4 of
`CONTRIBUTING.md` reserves for an internal failure. Leaving that route as it was
would be this defect rebuilt one route over; leaving it at `500` would report a
connectivity failure as the relay's own fault.

## Decision

### The row, and what it means

ADR-0025's table gains one row:

| Code | Status | Cause |
| --- | --- | --- |
| `CHAIN_UPSTREAM_UNREACHABLE` | 502 | The outbound request was rejected before any response arrived — DNS, connection refused, a TLS failure — and the configured timeout did not fire |

The row is a second code, not a re-reading of `invalid-payload`: that row keeps
its cause entirely, and a body that is truncated, unparseable or of the wrong
shape still answers `CHAIN_UPSTREAM_INVALID_PAYLOAD`. The two cannot share the
adapter's `catch`, which is where both used to land.

### The classification lives where the `fetch` call is

`requestUpstreamJson` wraps **only** `await fetch(url, { signal })` in a
`try`/`catch`. On a rejection it returns
`{ ok: false, failure: { reason: "unreachable", url } }`; the body read stays
outside that `try`, so a `response.json()` throw is still the adapter's
`catch`'s business and still reads `invalid-payload` there. The URL stays in the
internal `UpstreamFailure` type, where `request` and `invalid-payload` already
carry it, and it reaches no envelope (ADR-0025 §Decision: `/address/<addr>/…` in
a response is the address).

`ChainQueryFailure` gains `{ reason: "unreachable" }` — no status, no URL, no
cause — and the adapter's `requestJson` maps it to itself rather than through
`classify`, because no upstream status exists to classify. Every query the port
exposes reports it, because the classification is one shared path and not a
per-query branch: `fetchUtxos`, `fetchHistory`, `fetchTipHeight`, `fetchOutspend`
and `fetchTransaction` all inherit it.

The timeout keeps its own meaning. A rejection that follows the abort of the
caller's own signal is rethrown unchanged, not relabelled: the chain's timeout
controller still produces `timeout` through the adapter's existing `catch`, and
the price route's `c.req.raw.signal` — the caller's own abandonment — is not
turned into a price refusal: the rejection escapes `fetchPriceSeries` unchanged
instead of becoming `PRICE_PROVIDER_ERROR` or `PRICE_PROVIDER_INVALID_RESPONSE`.
A rejection with the signal not aborted is the transport failure.

### The refusal is an `AppError`, and the second consumer keeps its own code

`ChainUpstreamUnreachableError` in `apps/api/src/lib/errors.ts` carries
`CHAIN_UPSTREAM_UNREACHABLE` and 502, carries no `details`, and is exported from
`lib`'s barrel. `raiseFailure` in `chain.service.ts` gains its `case` and keeps
no `default`, so a `ChainQueryFailure` reason nothing maps is a compile error
rather than a fall-through — the shape of the defect this record repairs. The
message says the upstream could not be reached and names no payload, URL, host,
address or thrown error.

The price route maps the same reason to the existing `PriceProviderError`
(`PRICE_PROVIDER_ERROR`, 502) under a message naming connectivity. No new price
code is taken: no document names one, and the cause is the provider's
reachability rather than its payload, which is what the two existing price codes
already say apart.

### One outbound call, and no retry

The rule ADR-0025 states is unchanged. An unreachable upstream is surfaced on the
first rejection; nothing re-requests it.

## Consequences

- `apps/api/src/lib/upstream.ts` carries the new variant and the fetch-only
  `try`/`catch`; `apps/api/src/lib/upstream.test.ts` pins both halves of the rule
  with "reports a rejected request as unreachable" and "rethrows the rejection
  when the caller's signal aborted", and its four pre-existing cases (valid
  payload, forwarded signal, request failure, invalid payload) stay green
  unchanged.
- `apps/api/src/features/chain/chain.esplora-adapter.ts` carries the identity
  branch, and `apps/api/src/features/chain/chain.adapter.test.ts`'s "reports a
  rejected request as unreachable on every query" drives all five port queries
  with one stub rejecting as undici does for a DNS failure (`TypeError` with an
  `ENOTFOUND` cause) and asserts one outbound call. Its pre-existing "reports a
  truncated body as an invalid payload" case is the evidence that branch did not
  move, and the timeout is held at the route: `chain.test.ts`'s "C3 — keeps a
  fired timeout a timeout when the rejection reads as a transport failure"
  asserts 504 and `CHAIN_UPSTREAM_TIMEOUT` beside its pre-existing "surfaces a
  timeout as a gateway timeout", and its stub aborts through the same adapter
  `catch`, so the timeout is told apart by the caller's signal rather than by the
  rejection's shape.
- `apps/api/src/features/chain/chain.test.ts` holds the envelope: "C1 — answers a
  rejected request as the unreachable code" (502,
  `CHAIN_UPSTREAM_UNREACHABLE`) and "C5 — keeps the address and the host out of
  an unreachable refusal", which asserts the body carries neither the address,
  the configured host, `ENOTFOUND`, nor the thrown message, and that `details`
  is absent. Its "chain refusal codes" case now records ten scenarios, so the new
  code is distinct from every other chain refusal by assertion rather than by
  reading.
- `apps/api/src/features/price/price.test.ts`'s "maps a rejected provider request
  to a bad gateway" holds the second consumer's answer (502,
  `PRICE_PROVIDER_ERROR`) beside the two cases that keep a provider refusal and
  an unexpected payload distinct. Its "C12 — keeps an aborted caller signal a
  rejection rather than a price refusal" holds the abort rule at that seam: the
  service passes `c.req.raw.signal` through and `fetchPriceSeries` rejects with
  the caller's own rejection rather than serving a price refusal.
- `pnpm --filter @zk-sats/api test:unit` and `pnpm typecheck` carry all of the
  above from a fresh checkout.
- `docs/design/adr/0025-the-chain-query-relay.md` is not edited; its table gains
  this record's row by reference, and its index row in
  `docs/design/adr/README.md` is joined by this record's.
- #424 holds the client-side half: `packages/core/src/contract/index.ts`'s
  `isChainRelayFailureCode` does not list the new code and
  `apps/web/messages/en.json` has no copy for it, so a scan reports
  `CHAIN_QUERY_FAILED` rather than the new code. That is a change to `apps/web`
  and is deferred with its acceptance criteria.

## Non-goals

- Retrying an unreachable upstream, or a second outbound call of any kind
  (ADR-0025).
- Surfacing `CHAIN_UPSTREAM_UNREACHABLE` in the web client's failure codes or its
  copy — #424.
- Any change to the adapter's success path, the port's query signatures, the
  allowlist, the rate limit or the origin check, or to the rate-limit row and the
  upstream `429`'s configured wait (ADR-0029, ADR-0030).
