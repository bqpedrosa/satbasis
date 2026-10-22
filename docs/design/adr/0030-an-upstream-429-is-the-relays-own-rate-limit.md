# ADR-0030: An upstream 429 is the relay's own rate limit, not a cap

- Status: Accepted
- Date: 2026-10-22
- Issues: none. Reported from a real wallet import.
- Answers: the assumption ADR-0025 hands forward about the cap mapping. This
  record does not amend, replace or supersede ADR-0025; it settles one question
  that record left open.

## Context

ADR-0025 maps the two upstream caps from the endpoint, never from the message:
"a refused utxos call is the utxo cap, a refused history call is the history
cap — and proven against a stub. That mapping is an assumption this record hands
forward." The assumption was that the only 4xx the upstream produces for these
endpoints is a cap refusal.

It is not. Adding a Trezor descriptor and a Ledger descriptor both failed with
`CHAIN_HISTORY_LIMIT_EXCEEDED` — "One address has too much history for the chain
service to answer." The relay had asked for an address with no history at all.
Placed behind a logging proxy, the default upstream answered `429 Too Many
Requests` for the two addresses that failed; the same addresses answered `200`
with an empty history page moments later. The scan asks about an address per
`/history` call, at up to four in flight, so an ordinary 40-address import
outruns what the hosted upstream allows from one IP. Every such throttle was
being reported as a permanent cap and failed the whole import.

Two facts constrain the answer. The hosted upstream sends no `Retry-After` with
its 429, so the wait cannot be read from the response. And the web client already
paces a `CHAIN_RATE_LIMITED` refusal by waiting the relay's own `retryAfterMs`
and continuing the same walk (ADR-0029), so the refusal the client knows how to
handle is the one that never reached it.

## Decision

### 429 is a rate limit at the relay, not a cap at the endpoint

`ChainQueryFailure` gains a `rate-limited` reason. The Esplora adapter classifies
by status alone: `429` is `rate-limited`, any other `5xx` is `upstream-error`, and
any other `4xx` stays `refused`, which the service still turns into the
endpoint-scoped cap. `429` is the one status that is never a statement about the
address.

`raiseFailure` answers `rate-limited` as `ChainRateLimitedError` — status `429`,
code `CHAIN_RATE_LIMITED` — so the same status code and envelope the relay's own
budget produces cover both refusals. No new failure code is introduced and the
web client is unchanged: `CHAIN_RATE_LIMITED` with a `retryAfterMs` already
reaches `ChainQueryFailure.retryAfterMs` and the paced walk.

### The wait is operator configuration because the upstream does not name one

The upstream's window is not visible to the relay, so the wait is a knob beside
the ones ADR-0025 already fixes: `CHAIN_UPSTREAM_RETRY_AFTER_MS`, a positive
integer in `apps/api/src/lib/env.ts`, default `2000`. It travels in the error
envelope's `details.retryAfterMs`, which is where the rate-limit guard already
puts its own wait.

This is not the client-side invention ADR-0029 forbids. That record rejects a
wait written into `apps/web`, because it would become a second copy of the
relay's window. This wait is the relay's, set by the operator who chose the
upstream, and the client reads it from the envelope exactly as it reads a
budget refusal.

### The relay still makes one outbound call per query

No retry is added inside the relay. ADR-0025's "one outbound call per query and
no retry" stands, and pacing stays where ADR-0029 put it: in the walk.

## Consequences

- A throttled import continues instead of failing. The address that was refused
  is asked again after the configured wait; an address already answered is not
  asked twice.
- A persistently throttled upstream keeps the scan `syncing` with advancing
  progress for as long as the throttling lasts, because a paced refusal is
  indistinguishable from a slow one by design (ADR-0029). The alternative —
  failing the import, which is what the report describes — is the behaviour this
  record removes. An operator facing a permanently throttled upstream raises
  `CHAIN_UPSTREAM_RETRY_AFTER_MS` or points the relay at its own node, which
  ADR-0025's allowlist already permits.
- A cap refusal is still reported as a cap: the upstream 4xx with a non-JSON body
  that ADR-0025 probed for `>500` unspent outputs is unchanged, and a history
  page the upstream genuinely refuses for depth is still
  `CHAIN_HISTORY_LIMIT_EXCEEDED`. `429` is carved out of that mapping and nothing
  else is.
- The wait is learned by the client per refusal, so no web-side change is needed
  when the knob moves.
