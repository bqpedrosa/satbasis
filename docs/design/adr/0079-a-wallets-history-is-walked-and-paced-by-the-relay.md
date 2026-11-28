# ADR-0079: A wallet's history is walked and paced by the relay

- Status: Accepted
- Date: 2026-11-28
- Issues: #263. Overtakes, by name and clause and without editing any accepted
  record: ADR-0025's "one outbound call per query and no retry", ADR-0030's
  "no retry is added inside the relay" and its configured-wait-without-a-header
  sentence, ADR-0038's client-side page walk, and ADR-0039's stopping point at a
  mirror-only resource. It also overtakes #337's out-of-scope line "a retry or
  backoff policy beyond what #190 needs", for #263 alone. ADR-0039's chain route
  and confirmed-cursor rule stand, and ADR-0029's client pacing of the relay's
  own limiter stands. Adds to: ADR-0018, ADR-0026, ADR-0031.
- Reads: `apps/api/src/features/chain/chain.esplora-adapter.ts` (the walk and
  the pacing), `apps/api/src/features/chain/chain.schema.ts` (the envelope),
  `apps/api/src/features/chain/chain.port.ts` (the one port),
  `apps/api/src/features/chain/chain.config.ts` and `apps/api/src/lib/env.ts`
  (the page bound), `apps/api/src/lib/upstream.ts` (the `Retry-After` read),
  `apps/web/src/lib/chain/wallet-scan.ts` (the client's chunk loop),
  `packages/core/src/pagination/index.ts` and
  `packages/core/src/contract/index.ts` (`CursorPaginatedResponse`),
  `apps/api/scripts/probe-chain.ts` (the probe) and
  `docs/design/field-lists/sources.md` (`Sync now`, the progress fields).

## Context

ADR-0038 made the relay answer one page of an address's history and the browser
walk every page of every used address; ADR-0039 corrected the paging route and
pinned the confirmed-cursor rule. The walk works, and it costs the wrong thing:
one `Sync now` of a real descriptor spent 137 browser requests, one per history
page, one per `/utxos`, one per fee read. The relay's own limiter allows 120 per
minute per client, so a scan competes with itself, and a free public upstream
caps a deployment's IP at 700 requests per hour — about five scans an hour.

The browser also cannot pace the walk well. ADR-0029 makes a `CHAIN_RATE_LIMITED`
a pause, but the wait is the relay's fixed configured value, never the upstream's
own `Retry-After`, and the loop has no jitter and no attempt cap: a permanently
throttled upstream keeps a tab `syncing` forever.

The decision of *where* the walk lives was taken on 2026-11-27 and is recorded in
#263: option A, the relay walks an address's pages. This record fixes what that
decision needs in order to be implementable — the wire shape, the bound, the
pacing rules and the price.

## Decision

### 1. The relay walks the address's pages, on ADR-0039's route

`ChainPort.fetchHistory(address, cursor?)` reads `/api/address/{address}/txs`
first and then `/api/address/{address}/txs/chain/{last confirmed txid}` for each
continuation. `?after_txid=` is sent by neither the relay nor the web adapter.
The first page has no cursor; every later one is the last **confirmed** txid the
previous page carried, ADR-0039's rule applied to every page and not only the
first. A page carrying no confirmed transaction ends the walk; a page whose last
txid equals the cursor that produced it is `CHAIN_UPSTREAM_INVALID_PAYLOAD` on
the existing failure path. No page ceiling exists — ADR-0038 refused one and
this record adds none — and no boundary state is added or removed: ADR-0078's
`inconclusive` is the fourth the tree already carries, and the four stand.

### 2. One bounded answer, in §4.3's shape

A relay request is bounded to `CHAIN_HISTORY_PAGE_BOUND` upstream pages
(`apps/api/src/lib/env.ts`, default `5`) and says whether the address has more.
The answer is §4.3's `CursorPaginatedResponse<ChainHistoryTransaction>` inside
the standard `ApiResponse` envelope (§4.7), typed from `@zk-sats/core` (§6.5,
ADR-0018):

| Field | Meaning here |
| --- | --- |
| request `address` | the one address, as before |
| request `cursor` | §4.3's continuation; omitted for the first page, the upstream's txid passed through |
| `data` | the pages read, as `ChainHistoryTransaction` — `txid`, `status`, `vin`, `vout` unchanged |
| `pagination.nextCursor` | the last confirmed txid of the last page read when more remain, `null` when the walk ended |
| `pagination.prevCursor` | the cursor the request carried, `null` on a first request |
| `pagination.hasNextPage` | true exactly when `nextCursor` is non-null |

The bound is a transport fact. It never reaches a `ChainBoundaryState`, a
failure code, a message or a field list (#263's out-of-scope line).

`prevCursor` is a reading, not a capability: an address's history has one order,
so the field names where this answer began and promises no backward page. §4.3's
`limit` and `direction` are refused rather than carried: an upstream page's size
is 25–50 transactions and is not ours to set from a client's `limit`, and there
is no backward direction to name. The query is a strict object, so a request
naming `limit`, `direction`, `afterTxid`, an upstream, a host, a base URL, a
descriptor, an xpub or an address set is a `400 VALIDATION_ERROR` before any
outbound call.

The default is five because the configured host answered 50 transactions on
`/txs` and 25 on `/txs/chain/{txid}` when probed on 2026-11-28: five pages is
about 125–250 transactions per answer, so an ordinary address's one or two pages
still cost one relay request, while the 137-request wallet becomes about 20–28.

### 3. The pacing is the walk's, and the numbers are these

Each **page read** in the walk is tried up to `3` times. A rate-limited refusal
waits:

| Rule | Value |
| --- | --- |
| Honoured `Retry-After` | delta-seconds only, read off the response header |
| An unreadable `Retry-After` | the backoff path — RFC 9110 also allows an HTTP-date, which this record does not read |
| Backoff base | `CHAIN_UPSTREAM_RETRY_AFTER_MS`, default `2 000` ms — reused, so no second knob exists |
| Multiplier | `× 2` per attempt |
| Jitter | `0…250` ms added to every wait |
| Attempt cap | `3` reads of one page |
| A wait above `30 000` ms | not spent inside the request; the relay answers `CHAIN_RATE_LIMITED` carrying that wait for the client to pace |
| The cap's exhausted answer | `CHAIN_RATE_LIMITED` carrying **no** `retryAfterMs` |

The last row is what makes AC 4's bounded attempt count reachable at all: a
refusal the cap exhausts carries no usable wait, ADR-0029's "a
`CHAIN_RATE_LIMITED` that carries no usable wait" is a genuine failure, and the
scan ends with that code instead of looping.

The over-ceiling row above is the exception, and this record states it rather
than denying it. That answer *does* carry a usable wait, so ADR-0029's `paced()`
waits it and re-asks with no cap and no attempt count of its own: an upstream
that answered `Retry-After: 31` on every read keeps the scan `syncing` until it
relents. The loop this record's §Context names is closed on the cap's path and
unbounded on the hand-back path. The client's pacing is ADR-0029's, and a
client-side ceiling that turns a handed-back wait into a refused read is that
record's decision, not this one's: this record adds no cap to `paced()` and
declares the gap instead. The relay's own limiter's `429` and the over-ceiling
hand-back are otherwise paced by the client exactly as before.

The pacing is the **history walk's**. `fetchUtxos`, `fetchOutspend`,
`fetchTransaction` and `fetchTipHeight` keep ADR-0025's one outbound call and
ADR-0030's status and envelope, because the browser still paces those reads
itself and a relay that consumed their wait and then failed them would turn a
pause into a failed scan. Their `retryAfterMs` prefers a readable `Retry-After`
over the configured value, and answers ADR-0030's configured wait when the header
is absent or unreadable; nothing else about them changes — one outbound call, the
same status, the same envelope — and no retry is added for them.

### 4. What one answer can cost

A page read is at most three attempts. At most two of them pay a wait: a
rate-limited refusal that is retried pays the wait it was answered with, and the
longest §3 spends is a readable `Retry-After` at the ceiling, `30 000` ms, plus
the `250` ms of jitter, because only a wait strictly above the ceiling is handed
back. The last attempt is bounded by the `5 000` ms timeout, so the worst page
read is `(30 000 + 250) × 2 + 5 000 = 65 500` ms. An answer at the bound is five
such reads, about `328 s`. A timeout is not a rate limit and is not retried, so a
timed-out attempt ends the read rather than paying another, and the walk stops
on its first non-retryable failure. This record states the worst case and
declines to invent a ceiling on the whole answer; #263's criteria did not ask
for one, and a ceiling is a later decision.

### 5. The wire is the ticket's option A, and nothing else

- **Chosen: A.** The relay walks the pages, one client request per address per
  chunk, paced and bounded, and the relay stays stateless between requests
  (ADR-0025).
- **Refused: B, one request per scan.** The client posts the address set once and
  the relay answers every address's outputs. Cheapest — one request per scan —
  and it overtakes ADR-0025's one-address-at-a-time shape: the set would travel
  in a body, so the relay's "it stores no identifier of what it is asked"
  sentence and the log rules would have to hold for a body. It is also the
  hardest to pace: one long request with no progress and no partial answer.
- **Refused: C, keep the browser walk and make it cheap.** Cap the pages read
  per address (#245 refused it), cache pages upstream (state in a relay ADR-0025
  makes stateless), or accept the hourly cap as deployment configuration. Listed
  so it is refused explicitly rather than arrived at by accident.

### 6. The budget's meaning moves, and the deployment pays for every user

The relay's limiter still counts **client** requests and nothing changes about
its window. One budgeted request may now cost up to the bound in upstream calls,
and each page read is tried up to three times, so one answer can cost fifteen
outbound calls and 120 client requests a minute can be up to 1 800 upstream
requests. Before this record, each user's browser made its own upstream calls
from its own IP; now one deployment's egress IP spends a public host's hourly
cap for every user of that deployment. The remedy is the one ADR-0025 already
names — point
`CHAIN_UPSTREAM_BASE_URL` at a self-hosted Electrs — and #263 puts raising or
paying for a host's caps out of scope.

### 7. The client keeps its behaviour, and its chunk loop

The per-chain address walk, the 20-address gap, the per-chain progress, the
boundary states (four, ADR-0078's `inconclusive` among them) and the scan's
outcome are unchanged; `docs/design/field-lists/sources.md` §Screen still
describes `Sync now` exactly as it reads. `chainCursor` is deleted, because the
relay names the continuation and
the client mints none. The chunk loop stays — `walkHistoryTail`, which §1's bound
makes necessary: a used address's first page is read during the walk and its
later chunks in the same pass, each continuing from the `nextCursor` the previous
answer carried. The client keeps one guard of its own: a chunk that answers
`hasNextPage: true` with a `null` `nextCursor`, or with the cursor it sent, is
`CHAIN_UPSTREAM_INVALID_PAYLOAD`.
An address whose history exceeds the bound costs one client request per chunk,
each continuing from `nextCursor`.

## Evidence

- `apps/api/src/features/chain/chain.adapter.test.ts` holds the walk's route, the
  all-unconfirmed page, the bound's "more", the empty continuation, the repeated
  cursor and the pacing cases.
- `apps/api/src/features/chain/chain.test.ts` holds the envelope over the route,
  the strict query's refusals and the exhausted cap's answer.
- `apps/web/src/lib/chain/wallet-scan.test.ts` counts the port's `history` calls
  per used address and per chunk, and holds the client's guard.
- `apps/api/scripts/probe-chain.ts` is the probe a fresh checkout carries:
  `pnpm probe:chain --address <address>`, run against whatever
  `CHAIN_UPSTREAM_BASE_URL` names. It prints the calls it made (with the address
  redacted), the pages read, the transactions and outputs received, whether more
  remained, and whether a refusal carried `Retry-After`. It is not part of
  `pnpm verify` and no gate runs it (ADR-0039's §Consequences), so one recorded
  run is the evidence: a host that refuses it is a finding recorded, not a
  green.
- `apps/web/playwright/sources.spec.ts` holds the browser case: `Sync now` on a
  stored wallet reads each used address's history in chunks, sends no
  `afterTxid`, and stores every output.

## Consequences

- A wallet whose used addresses' histories fit one answer costs one `history`
  request per used address instead of one per page; an address whose history does
  not fit costs one per chunk of the bound.
- The relay, not the browser, now carries the upstream's `Retry-After` and the
  jitter. The attempt cap turns a throttled upstream whose waits the cap exhausts
  into a failed scan with `CHAIN_RATE_LIMITED`. A wait handed back above the
  ceiling is paced by ADR-0029's `paced()` and ends only when the upstream
  relents (§3): that is the gap this change declares, not a state it closes, and
  no sentence here claims the tab always stops.
- The default host sends no `Retry-After` (recorded in `apps/api/.env.example`),
  so the fallback backoff is the deployed path and the header read is the
  self-hosted one. ADR-0030's configured wait is still what a single-shot query
  answers with when the header is absent.
- One deployment's IP now bears the upstream cost for all of its users (§6).
  This record does not change the caps and does not add a second upstream.
- ADR-0025's, ADR-0030's, ADR-0038's and ADR-0039's overtaken clauses are read
  from here; none of those records is edited, and ADR-0029's client pacing of the
  relay's own limiter still stands.
- `CONTRIBUTING.md` §8.5 gains the rule that a criterion names the test file and
  the test, and the probe or scenario against the configured upstream for a
  transport fact, because every criterion this change's predecessor wrote was
  `(unit)` against a stub that agreed with the client (ADR-0039's own lesson).
