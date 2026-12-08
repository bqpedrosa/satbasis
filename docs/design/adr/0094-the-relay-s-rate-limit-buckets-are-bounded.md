# ADR-0094: The relay's rate-limit buckets are bounded

- Status: Accepted
- Date: 2026-12-08
- Issues: #504
- Adds to: ADR-0025 (its §"Allowlist, rate limit and origin check" gains a
  bound on the limiter's counters, a reclamation rule and a policy for a client
  arriving at a full map; its bytes are not edited)
- Reads: ADR-0025 (the budget, the window, the client-identifier derivation and
  the `CHAIN_RATE_LIMITED` row), ADR-0058 (the append-only shape: a new record
  that names the clause it supplies and leaves the accepted record standing),
  ADR-0029 and ADR-0030 (the client's pacing and the upstream `429`'s own wait,
  both untouched), ADR-0076 (publishing state the process already holds is not
  ADR-0017's test switch), ADR-0019 and ADR-0020 (nothing persisted changes),
  `apps/api/src/lib/rate-limit.ts`, `apps/api/src/lib/rate-limit.test.ts`,
  `apps/api/src/app.ts`, `apps/api/src/features/chain/chain.guards.ts` and
  `apps/api/src/features/chain/chain.test.ts`

## Context

ADR-0025 fixes the limiter as "per client, keyed by the hashed identifier the
log line carries, in memory and per process; a restart resets the counters",
with a budget of `CHAIN_RATE_LIMIT_BUDGET` (120) per
`CHAIN_RATE_LIMIT_WINDOW_MS` (60 000). Its §Consequences bounds durability —
"The relay holds no state between requests except the limiter's counters. A
restart resets both the counters and the salt; neither is persisted" — and says
nothing about size.

`apps/api/src/lib/rate-limit.ts` therefore held `const buckets = new
Map<string, Bucket>()` with no cap and no reclamation. A bucket was created for a
key and never removed: not when its window expired, and not when the map grew.
`createRateLimiter` is built once per application in `apps/api/src/app.ts`, so
the map lived as long as the process and its size was the number of distinct
client identifiers that process had ever seen.

The key is partly the client's own to choose. ADR-0025 §"The client identifier"
makes the Nth entry from the right of `x-forwarded-for` the key, so a deployment
with `TRUSTED_PROXY_HOPS >= 1` takes a value any client that reaches the proxy
can vary; at 0 hops the key is the peer address, which an attacker holding an
IPv6 /64 rotates for free. An unauthenticated stream of distinct keys was
therefore an out-of-memory path on a service whose whole point is to be cheap to
run.

## Decision

### 1. The bound is a constant

`MAX_RATE_LIMIT_BUCKETS = 10_000` is a module-scope numeric literal in
`apps/api/src/lib/rate-limit.ts:15`, `SCREAMING_SNAKE_CASE` per
`CONTRIBUTING.md` §4.4. It is not an `envSchema` key, not a `createRateLimiter`
option and not a per-request value: the cap is the limiter's own, and a
deployment does not choose it.

At 120 requests per 60 000 ms per client, 10 000 buckets is roughly 83 clients
saturating their budget at once — far above one relay process's honest working
set — and ten thousand 64-character keys with their counters when filled, which
closes the growth path rather than narrowing it.

### 2. An elapsed window is reclaimed on the next `consume`

`reclaimExpired` (`:28-36`) sweeps the map from its front while the front
bucket's window has elapsed — `at - windowStartedAt >= windowMs` — and returns at
the first live bucket. There is no timer and no interval: reclamation is a
property of `consume`, so a process that receives no request holds only the
buckets it already had, and a restart is still the only thing that clears them
wholesale.

The cost is amortised. A request pays for the buckets it reclaims, not for the
map's size: the sweep stops at the first live bucket, and nothing scans the map.
It is correct only because `Map` iterates in insertion order and every insertion
is at the tail with `windowStartedAt` equal to the current clock reading, so the
front is always the earliest window. A key whose window is restarted is
necessarily one that has just been deleted by the sweep, so it re-enters at the
tail and the ordering holds.

That invariant rests on a clock that does not step backwards. A `now()` reading
earlier than a bucket already in the map — an NTP correction, a restored VM —
inserts an earlier window at the tail, where it sits behind a live bucket the
sweep stops at: it is reclaimed once the buckets ahead of it elapse, so it
outlives its own window by at most one window, and a countdown read from it can
name a figure above `windowMs`. The limiter does not defend against a clock that
steps backwards, and ADR-0025's per-process lifetime makes a restart its
correction.

### 3. A full map admits the arrival and evicts the oldest bucket

After the sweep, an insertion that would exceed the bound deletes the map's
front entry (`:38-41`, `:51-54`) and then inserts the arrival, which is served with a fresh
window. The front entry is the oldest by the invariant above; it may be live or
it may be the earliest one still inside its window when the clock is held still.

The consequence the cap cannot avoid is stated rather than hidden: **evicting a
live bucket hands that client a fresh budget.** A flood of attacker-chosen keys
can cost an honest client its count, but it cannot lock it out — an honest
arrival displaces an entry the flood planted and is served, and the client whose
bucket was evicted at worst restarts a window.

Refusing the arrival was the alternative, and it was declined. With the clock
still, nothing expires, so a full map would refuse every unseen client for as
long as the flood continued — a cheaper denial of service than the memory growth
being fixed — and `retryAfterMs` would have to name a figure for a client
that has no window of its own, which the `CHAIN_RATE_LIMITED` row's
`retryAfterMs` does not describe.

### 4. The limiter publishes how many buckets it holds

`RateLimiter` gains `bucketCount: () => number` (`:6`, `:44`), returning
`buckets.size`. It is state the process already holds, on the surface the
constructor already returns, and it is what lets the bound and the reclamation
be asserted without a test reaching into the module's map. It is not a test-only
flag, not an environment switch and not a new stored shape (ADR-0076).

### 5. The clock is injected

`createRateLimiter` takes `now?: () => number`, defaulting to a function that
reads `Date.now()` at call time (`:20`) rather than capturing the reference at
construction. The default keeps the route-level case
`apps/api/src/features/chain/chain.test.ts` "names the window boundary that is
left to wait" proving its countdown while it spies on `Date.now`; the injection
is what lets the reclamation and bound cases be decided without a timer, a sleep
or `vi.useFakeTimers`. The budget, the window, the key derivation and every code
on the wire keep the values ADR-0025 fixed.

## Consequences

- The bound, the reclamation rule and the full-map policy are held by
  `apps/api/src/lib/rate-limit.test.ts`: "reclaims a bucket whose window has
  elapsed without a restart", "keeps a bucket whose window outlasts another's",
  "never holds more than the bound under a stream of distinct keys", "serves an
  arriving client at a full map and restarts the evicted client's window" and
  "counts one bucket per distinct key". "opens a fresh window when the injected
  clock passes the window" holds the injected clock, and "allows a key until its
  budget is spent" and "counts the wait down without restarting it on a refusal"
  hold the count and the countdown.
- `apps/api/src/lib/rate-limit.ts` is the only production file this change
  alters. `apps/api/src/app.ts` still builds one limiter per application and
  `apps/api/src/features/chain/chain.guards.ts` still translates a refusal into
  `ChainRateLimitedError`, so the `429 CHAIN_RATE_LIMITED` and its
  `retryAfterMs` are unchanged and `apps/api/src/features/chain/chain.test.ts`
  keeps its cases with no edit.
- An evicted client is not logged: the limiter holds no logger, and the
  completion line `apps/api/src/lib/http-logger.ts` writes names the request's
  client identifier and no limiter decision. A surface that reports evictions is
  not this record's, and nothing stores one.
- Nothing is persisted, restored or transported: no Dexie version, no `.zksats`
  member, no route, no response schema and no `envSchema` key changes. ADR-0025's
  per-process lifetime and its durability non-decision stand, and ADR-0019 and
  ADR-0020 have nothing to reach here.
