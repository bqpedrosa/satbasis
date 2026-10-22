# ADR-0029: The client paces the walk across relay windows

- Status: Accepted
- Date: 2026-10-22
- Issues: #186, #179
- Amends: nothing. This record does not amend, replace or supersede ADR-0025; it
  states how the consumer of the budget ADR-0025 fixes behaves.

## Context

ADR-0025 fixes the chain-query relay at one outbound call per query, no upstream
retry, and a budget of `CHAIN_RATE_LIMIT_BUDGET` (120) requests per
`CHAIN_RATE_LIMIT_WINDOW_MS` (60 000) per client, per process. Both values are
operator configuration, and a client that exceeds the budget receives
`CHAIN_RATE_LIMITED` with `retryAfterMs` in the error envelope — the number of
milliseconds left in the client's window.

#186 gives a wallet whose walk ended on a used boundary address a **deeper
scan**, which re-derives from the descriptor and re-queries from index 0 at a
raised limit. That walk may spend up to 200 relay calls (100 addresses per
chain), so it cannot fit one window. The first implementation treated the
refusal as a scan failure: it aborted, discarded the wallet's chain state and
restarted the next attempt from index 0, so the deeper scan could never finish
for the wallet the control exists for.

Two ways out were rejected. Raising the budget or widening the window would
change ADR-0025 for every caller to serve one control. Inventing a client-side
wait would duplicate operator configuration in `apps/web` and drift from it the
first time the budget moved. The remaining decision is what the client does with
a refusal that the relay itself says is temporary.

## Decision

### A rate-limit refusal is a pause, not a failure

On `CHAIN_RATE_LIMITED` the walk waits the relay's own `retryAfterMs` and then
continues the same walk. It does not abort, it does not discard the wallet's
stored chain state, and it does not restart from index 0. The refused address is
asked again; an address already answered in this walk is not asked a second
time.

`discardChainState` remains the outcome of a genuine failure only: an upstream
error, timeout, invalid payload, either upstream cap, an allowlist or origin
refusal, an unreachable relay, an unclassified query failure, a chain-state
write failure, and a `CHAIN_RATE_LIMITED` refusal that carries no usable wait. A
refusal without a usable `retryAfterMs` is not paced, because waiting for an
invented duration would be the client-side copy of the window this record
forbids.

### The wait travels from the relay

`rate-limit.ts` computes `retryAfterMs`, and `createRateLimitGuard` already puts
it in the error details. The change carries it through the `ApiResponse` error
envelope into the web client's `ApiError.details` and into
`ChainQueryFailure.retryAfterMs`. The client accepts it only when it is a finite,
non-negative number and otherwise exposes no wait.

No budget or window value is written into `apps/web`. A deployment that changes
`CHAIN_RATE_LIMIT_BUDGET` or `CHAIN_RATE_LIMIT_WINDOW_MS` changes server
configuration only; the client follows because the wait it uses is the one the
server named.

### The walk extends past a proven gap

A deeper scan is defined by the glossary's per-chain address limit: **100 per
chain**, on both chains. The discovery pass therefore cannot pre-derive a fixed
list and stop there. It walks each chain one index at a time, asks the relay
about that address, records the answer, and continues while fewer than 20
consecutive addresses are unused and fewer than 100 have been walked. It stops
on a proven 20-address gap or on the limit. The stored address rows are exactly
the addresses that were queried, so a row never exists for an address the scan
did not ask about.

A deeper scan re-queries from index 0 and stays self-contained: it derives from
the descriptor and re-observes what it already stored rather than reusing stored
rows to save requests. ADR-0026 makes a re-observation a merge, so re-querying
is safe.

A second deeper scan uses the same limit of 100. If the wallet is boundary-used
again at that limit, the scan reports that as its answer — further addresses may
be in use at the raised limit. There is no automatic escalation and no
progression scheme; progress beyond 100 is a separate decision (#216).

### A crossed window is invisible in the outcome

The stored status is `syncing` before the walk and stamped when it ends, so a
scan that crosses two windows renders `syncing` with advancing progress and ends
in exactly the state a single-window scan reaches: the same status, counts,
boundary state, written rows and cleared `lastError`, whether it took one window
or three. No new scan status, persisted field or schema version is introduced
for a paused walk.

## Consequences

- A scan may span several relay windows. Its duration is bounded by the relay's
  configuration and the number of refusals, not by an attempt count the client
  invents.
- The relay's budget and window remain the only sizing controls, and ADR-0025 is
  unchanged. No budget rises and no window widens.
- The scan-progress surface (`ChainScan.scannedAddresses` and
  `Sources.wallet.progress`) reports a paced scan without a new field.
- A refusal that carries no usable wait still ends the scan as a failure with
  `CHAIN_RATE_LIMITED`, which keeps the failure path honest for a relay that
  answers without the wait.
- Pacing is proved at the walk seam with a port that refuses with
  `retryAfterMs`, not through the Playwright scenario: the demo fixture's walk
  fits one window, so that scenario passes with or without pacing.
