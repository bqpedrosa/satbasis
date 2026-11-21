# ADR-0025: The chain-query relay — one port, three queries, and no client in the log

- Status: Accepted
- Date: 2026-10-20
- Issues: #33, #179, #180

## Context

`#179` places the chain query seam in `apps/api`: the browser must never speak to
a public chain service directly, and must never send its address set from its own
IP. The relay therefore answers for one address at a time, against an
Esplora-compatible REST upstream. The default is the hosted
`https://mempool.space`; a self-hosted Electrs node speaks the same surface, so a
second implementation must be addable without moving a caller. Electrum, in any
form, is out of scope.

`apps/api` is stateless and has no authentication — only CORS, which is bypassed
outside a browser. It stores no ledger, no address history and no identifier of
what it is asked. The price provider already defaults to the same host and is
reached through `lib/upstream.ts`; the request line is already produced once, by
`httpLoggerMiddleware`.

Two questions were left to the implementation: where the log line's client
identifier comes from and how it is salted, and who chooses the upstream. Both
are decided here as they were answered for the change.

## Decision

### One port, three queries, one construction point

`ChainPort` declares the three queries `#179` names, each answering a typed
result rather than throwing an HTTP concern:

- `fetchUtxos(address)` — the unspent outputs at one address: `txid`, `vout`, the
  value in sats, and a status carrying `block_height`, `block_hash` and
  `block_time`;
- `fetchTransactionCount(address)` — how many transactions the address's history
  page carries;
- `fetchTipHeight()` — the current tip height.

A failure is `{ ok: false, failure }` with `reason` one of `refused`,
`upstream-error`, `timeout` or `invalid-payload`, the upstream status where there
is one, and no URL: `lib/upstream.ts`'s `UpstreamFailure` carries `url`, and
putting it in an error envelope would write `/address/<addr>/…` into a response.

The Esplora adapter implements all three. `createChainPort(config)` is the single
construction point, so a second adapter is a branch there and no route, service
or caller changes. The route depends on the port type. There is one outbound call
per query and no retry.

The relay mirrors rather than normalises. `block_time` is passed through in the
upstream's seconds; converting it belongs to the consumer that builds the ledger
event. An unconfirmed status upstream is `{"confirmed": false}` with the three
block fields absent, and the relay emits all three as explicit `null`s — the
`null` is the confirmation state. A **confirmed** status that omits any of them is
`CHAIN_UPSTREAM_INVALID_PAYLOAD`, never a silent `null`, because reporting a
confirmed output as unconfirmed would move its `occurredAt`.

`transactionCount` is the number of transactions on the upstream's history page.
The page is bounded (50 mempool plus 25 confirmed), so the count answers "does
this address have a history, and roughly how much", not "how many transactions
does it have in total". It is the query that makes the history cap a code.

Probes against the live default upstream on 2026-10-19 fixed three shapes the
adapter depends on: the tip endpoint serves a bare number as `text/plain`, so the
existing JSON requester parses it; the unspent-output cap is an upstream **4xx
with a non-JSON body**, so it is mapped from the status and never by parsing the
message; and an unconfirmed transaction status omits the block fields rather than
nulling them. The hosted instance did not visibly refuse a deep history page
during the probe, so the history cap is mapped from an endpoint-scoped upstream
refusal — a refused utxos call is the utxo cap, a refused history call is the
history cap — and proven against a stub. That mapping is an assumption this
record hands forward.

### Allowlist, rate limit and origin check — access control, not CORS

- **The upstream is operator configuration only.** `CHAIN_UPSTREAM_BASE_URL`
  (default `https://mempool.space`) is deployment configuration, checked against
  `CHAIN_UPSTREAM_ALLOWED_HOSTS` against `new URL(baseUrl).hostname`,
  case-insensitively. The allowlist is how a self-hosted operator points the
  relay at their own node without the relay becoming an unauthenticated open
  proxy. No chain route accepts an upstream, host or base-URL parameter: the
  query schemas are strict objects, so a request that carries one is a validation
  refusal, not a hint. AC 2 is proved against the *configured* host — an app
  whose configured host is outside the allowlist answers with the allowlist code
  and never calls `fetch`.
- **The rate limit is per client**, keyed by the hashed identifier the log line
  carries, in memory and per process; a restart resets the counters. The budget
  and window are `CHAIN_RATE_LIMIT_BUDGET` (120) and
  `CHAIN_RATE_LIMIT_WINDOW_MS` (60 000) — one scan plus a retry fits.
- **The origin check is on the server.** `Origin` must equal `CORS_ORIGIN` when
  present. CORS headers are not access control, and a non-browser client never
  sends `Origin` at all, so a request with no `Origin` is served rather than
  treated as foreign.

All three run before validation and before any outbound request. Every refusal is
an `AppError` subclass mapped by `app.onError` to the `ApiResponseError`
envelope; none carries upstream content in its details.

### The completion line has no request in it

`httpLoggerMiddleware` logs the method, the status, the latency and the hashed
client identifier. It no longer logs the path, and it never logs the query
string, the address, a request header or the response body — on the success path
or on any failure path, which is what makes the hosted instance able to see which
addresses are queried and nothing else. The line is produced once, for every
route the middleware wraps, so a new route inherits the rule instead of
reimplementing it. The feature logs nothing of its own.

The line keeps the pre-existing `requestId` correlation binding, which is either
the server's own UUID or the caller's `x-request-id` echoed back to it; it
identifies the request to its own caller and no one else's.

### The client identifier: peer socket address, configured hop count, per-process salt

The identifier is the peer socket address from `@hono/node-server`'s
`getConnInfo`, not the port, and `TRUSTED_PROXY_HOPS` (integer, default 0, a field
of `envSchema`) says how many proxies the deployment terminates:

- **0 hops** ignores `x-forwarded-for` entirely, so a direct client cannot choose
  its own key;
- **N hops** takes the Nth entry from the right of `x-forwarded-for`, because only
  the value a trusted proxy appended on the right is trustworthy and a client can
  prepend whatever it likes;
- fewer entries than N, an empty entry at that position, or no connection binding
  at all falls back to the peer socket address (the literal `unknown` when even
  that is absent) — never to a client-supplied string, and never to a 500.

The address is hashed with `sha256` over a salt generated once per process from
`node:crypto`'s `randomBytes(32)`. The salt is never configured: an unsalted
`sha256` of an IPv4 address is reversible by enumerating 2^32 addresses, which
would turn the line into the durable client identifier this change exists to
avoid, and an operator-held secret would buy cross-restart correlation the
in-memory limiter cannot use anyway. The limiter and the log line key on the same
value by construction — the middleware sets it once and both read it.

### The upstream's limits are codes, not empty results

| Code | Status | Cause |
| --- | --- | --- |
| `CHAIN_UPSTREAM_NOT_ALLOWED` | 502 | The configured upstream host is outside the allowlist |
| `CHAIN_RATE_LIMITED` | 429 | The client exceeded its budget for the window |
| `CHAIN_ORIGIN_FORBIDDEN` | 403 | `Origin` names a foreign site |
| `CHAIN_UTXO_LIMIT_EXCEEDED` | 502 | The upstream refused the address for too many unspent outputs |
| `CHAIN_HISTORY_LIMIT_EXCEEDED` | 502 | The upstream refused the history page as too deep |
| `CHAIN_UPSTREAM_ERROR` | 502 | The upstream answered 5xx, or refused the tip query |
| `CHAIN_UPSTREAM_TIMEOUT` | 504 | The upstream did not answer within `CHAIN_UPSTREAM_TIMEOUT_MS` (5 000) |
| `CHAIN_UPSTREAM_INVALID_PAYLOAD` | 502 | The body was truncated, unparseable, or of the wrong shape |

No refusal is an empty list and no empty list is a refusal: an address with no
unspent outputs is a `200` with `[]`. `AppErrorStatus` gains `504` for the gateway
timeout.

### The values

`CHAIN_RATE_LIMIT_BUDGET` 120 per `CHAIN_RATE_LIMIT_WINDOW_MS` 60 000; the
upstream timeout 5 000 ms; a full 64-hex-character digest for the client
identifier. The address input is a bech32 or base58 address only — a descriptor,
an `xpub`, a `txid` or an address set is refused by the query schema before any
outbound call, so an upstream 4xx can only be one of the two documented caps.

## Consequences

- `apps/api` gains a chain feature owning its schema, route, service, port and
  adapter; `packages/core` is untouched, no Dexie store, index or version is
  added (ADR-0019), and `utxoSchema` gains no `blockTime` or `blockHash` — the
  relay's response is a transport mirror of Esplora, not a persistence shape
  (ADR-0006).
- `createApp({ config, logger })` becomes the composition seam: the parsed
  environment and the destination are injected rather than read at import, so a
  test can configure a non-default upstream, budget or timeout without mutating
  `process.env`. `app` and `AppType` are unchanged for the web client.
- The relay holds no state between requests except the limiter's counters. A
  restart resets both the counters and the salt; neither is persisted, and no
  cache, address or path is retained.
- The history cap rests on the endpoint-scoped mapping recorded above; a future
  upstream that refuses a deep page with a different status or a 200 would need
  this record revisited with probe evidence.
- The rate limit is per process, so a multi-instance deployment gets a budget per
  instance. A shared store is a separate decision, deliberately not taken.
- Every route's completion line loses `path`; the web client is not part of this
  change and the chain route's consumers arrive with the scan.
