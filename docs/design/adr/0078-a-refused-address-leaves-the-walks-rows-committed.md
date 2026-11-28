# ADR-0078: A refused address leaves the walk's rows committed

- Status: Accepted
- Date: 2026-11-28
- Issues: #220. Supersedes ADR-0029's assignment of `discardChainState` to "a
  genuine failure only" as it applies to a per-address refusal and to any
  failure once a run has observed something; extends ADR-0031's three boundary
  states with a fourth; supersedes ADR-0038's Decision section "A fourth
  boundary state is refused", the second bullet of its Non-goals, its Decision
  section's repeated-cursor loop guard — the page is still refused with
  `CHAIN_UPSTREAM_INVALID_PAYLOAD`, but the scan keeps what answered instead of
  failing with its chain state discarded — and its §Consequences sentence that
  an upstream which does not honour `after_txid` makes the scan discard its
  chain state; supersedes ADR-0042 §Decision's "a failed walk discards the
  wallet's `addresses` and `utxos` rows" premise. ADR-0026's "a failed
  chain-state write is not a storage-write failure" stands.
- Reads: `packages/core/src/contract/index.ts` (`CHAIN_BOUNDARY_STATES`),
  `packages/core/src/wallet/walk.ts` (`boundaryStateOf`, `completedChainWalk`),
  `apps/web/src/lib/chain/wallet-scan.ts` (`scanWallet`, `paced`,
  `observedWalk`), `apps/web/src/lib/chain/scan-rows.ts`
  (`makeChainAddressRows`), `apps/web/src/lib/wallet-scan-run.ts` (the outcome
  stamp), `apps/web/src/app/(app)/sources/_components/source-list.tsx` (the
  row), `apps/web/src/app/(app)/sources/_components/wallet-descriptor-form.tsx`
  (the scan panel), `apps/web/src/app/(app)/sources/_lib/sources.ts`
  (`hasNoUsedAddresses`), `apps/web/src/mocks/handlers.ts` (the
  `walletRefusal` scenario), `docs/design/field-lists/sources.md` and
  `docs/design/glossary.md`.

## Context

One address the relay cannot answer for ended a wallet's whole scan.
`observedWalk` captured the first refusal as a shared `failure`, the other
addresses on that chain were never asked, `recordAddresses` ran only after both
chains finished, and the catch called `discardChainState` and returned a failed
scan. An import or sync then reported 0 addresses, 0 outputs and 0 sats and
stamped the source `error`, losing every row the walk had already observed.

That was ADR-0029 working as written: the record assigned `discardChainState` to
a genuine failure, and listed an upstream error, a timeout, an invalid payload,
either upstream cap, an unreachable relay, an unclassified query failure, a
chain-state write failure and a waitless rate-limit refusal among them. A
*single address* is not the wallet, though, and the addresses that trip those
codes are ones a personal wallet genuinely holds: a payout address with more
than 500 unspent outputs, an address whose history exceeds the upstream's page,
a transient timeout that a rescan would clear if the rows were not thrown away.

The three boundary states could not describe what such a walk found.
`complete` claims the 20-address gap was proven, and the two
`limitReached…` states claim an address limit ended the walk; none of them is
true of a walk that stopped at an index the relay did not answer for.

## Decision

### 1. A walk commits what it observed, one chain at a time

`scanWallet` writes each chain's address rows as that chain's walk ends, through
`recordAddresses` and the per-chain builder `makeChainAddressRows`, instead of
once at the end for both chains. A refusal at index `k` therefore leaves that
chain's rows `0..k-1` committed and the other chain's rows untouched; the two
chains no longer stop each other, which is ADR-0029's "each chain is walked
independently" reaching the failure it did not cover.

`discardChainState` leaves the scan's failure path. Chain state is cleared only
by removing the wallet (`apps/web/src/lib/sources-store.ts`,
`apps/web/src/hooks/use-source-intake.ts`'s intake rollback), by a restore
(ADR-0021, ADR-0026) and by "delete all local data". A scan merges into the rows
it finds and wipes nothing, which is what ADR-0026's port shape already said.

### 2. The fourth boundary state is the discovery walk's stop

`CHAIN_BOUNDARY_STATES` gains `inconclusive` beside `complete`,
`limitReachedBoundaryUsed` and `limitReachedBoundaryUnused`;
`boundaryStateOf(gapProven, boundaryUsed, stopped)` takes the stop reason as a
third argument, and `completedChainWalk(chain, addresses, state, stopped)`
finishes a walk whose address list is empty. A stopped chain's `ChainWalk`
carries only the rows it committed: `highestUsedIndex`, `usedCount`,
`scannedCount` and `boundaryUsed` describe `0..k-1`, and `boundaryUsed` is
`false` when it committed nothing. A run that committed no address row at all
keeps `boundaryState: null`, which `field-lists/sources.md` states for a failed
scan.

A chain's own write can stop it the same way. When `recordAddresses` rejects,
the scan replaces that chain's walk with an empty stopped one
(`stoppedChainWalk`), so the chain reads `inconclusive` with `scannedAddresses:
0` and `boundaryUsed: false`, and the run names `CHAIN_STATE_WRITE_FAILED`. The
other chain is unaffected — it keeps the rows and the boundary state its own
walk reached — and the run stays `active` when it committed any row, which is
why `docs/design/glossary.md` §Gap limit and `field-lists/sources.md` name a
write that could not land beside an address that could not be read as the
fourth state's causes.

`WalletScan.status` keeps its three members. `complete` means the walk ended and
inconclusive is a *chain* property — the walk, the gap and the boundary are per
chain, and one chain may be complete while the other stopped — so adding a
fourth status would widen `WALLET_SCAN_STATUSES` and the panel's progress state
for a claim the chain row already carries.

**This is not ADR-0038's page cut.** ADR-0038 refused a fourth state for a
truncated *history*, and its reason was that the deeper scan raises addresses
and not pages, so the control could not change the answer. A discovery walk that
stopped at an unanswered index has not asked every address it was entitled to
ask, and the deeper scan re-walks from index 0 and does ask them again, so the
control can change the answer. The claim the copy makes is the one the walk
supports: an address could not be read, so addresses beyond it were not walked —
never that funds sit beyond the derived range, which only the two limit states
say.

### 3. A run that committed a row is `active` with the refusal code

`wallet-scan-run.ts` stamps `status: result.ok ? "active" : "error"` and
`lastError: result.code`. `active` is the state that says the rows are usable,
and `recordWalletScanOutcome` already stamps `lastSyncedAt` for `active` and
preserves it for `error`
(`apps/web/src/lib/db/source-repository.ts`). `error` is kept for a run that
observed nothing usable: a refusal at the first address of both chains, or an
address write that landed nothing. A `recordUtxos` failure after the per-chain
address writes is the `active` case, because those address rows are usable.

### 4. A refusal inside a pass skips its subject, never the scan

A `/utxos` refusal on an address already known used skips that address's
outputs and records the code; the chain keeps its coverage and its boundary
state and the other addresses' outputs are still written. A history tail page, an
outspend read and a transaction read for a fee behave the same way: what answered
is committed, the code is recorded, and the chain's boundary state stays the one
its discovery walk reached. ADR-0036's "an unobserved spend is not unspent" is
why the read is kept as a refusal rather than silently treated as unspent, and
ADR-0026 is why nothing is discarded.

### 5. Two attempts for a transient code, one for a cap, and no invented wait

`paced` re-attempts a call that fails with `CHAIN_UPSTREAM_TIMEOUT`,
`CHAIN_UPSTREAM_UNREACHABLE` or `CHAIN_UPSTREAM_INVALID_PAYLOAD` once
(`MAX_ATTEMPTS = 2`). `CHAIN_UTXO_LIMIT_EXCEEDED` and
`CHAIN_HISTORY_LIMIT_EXCEEDED` are asked once: a second identical request cannot
change an answer that is a property of the address. A `CHAIN_RATE_LIMITED`
refusal is not an attempt: it is still a pause for the relay's `retryAfterMs`
and can repeat, and a refusal with no usable wait still ends that call, as
ADR-0029 states. No millisecond value is added to `apps/web`; the module-scope
attempt count is the only new number.

### 6. One code names the run, chosen in a fixed order

`lastError` is one string, so a run names one refusal: a chain 0 refusal (its
address write's `CHAIN_STATE_WRITE_FAILED` before its discovery walk's code),
then a chain 1 one, then the unspent-output pass's refusals in chain-then-index
target order, then the spend read's and the fee read's in their stored-key order,
and `CHAIN_STATE_WRITE_FAILED` when the merge or the utxo write failed. Two runs
over the same answers therefore name the same code whatever order the concurrent
chains resolve in.

### 7. The totals are a lower bound, and the row says so

A wallet row that is `active` with a `lastError` renders
`Sources.wallet.lastErrorPartial` — "Some addresses could not be read (…) ·
these totals are a lower bound" — and every other row keeps
`Sources.lastError`. The scan panel's headline is `Sources.wallet.scanStopped`
instead of `Sources.wallet.scanDone` while a chain reads `inconclusive`, and
`hasNoUsedAddresses` requires both chains to read `complete`, so a partial walk
that happened to see no used address never claims the account is fresh. Both
boundary copy families — `Sources.wallet.boundaryStates.*` and
`Sources.wallet.deeper.*` — carry the fourth key, because next-intl fails on a
key it cannot find and the deeper answer renders a stopped chain's state.

### 8. The pairing pass is excluded by the rows, not by the state

`produceUnpairedOutflowDecisions` never reads a boundary state.
`chainProvesGap` (`packages/core/src/chain-state/produce.ts`) and `provenGap`
(`apps/web/src/lib/wallet-summary.ts`) both derive from stored rows, and a walk
that stopped on a refusal never stored the 20th consecutive unused row, so
neither can be satisfied by what it committed. The exclusion is therefore named
in this record and pinned by a test rather than left to "anything that is not
`complete`", and it is not `lastSyncedAt`'s job: a partial run now stamps that
field. `offersDeeper` keeps ADR-0031's row-derived rule, so a stopped chain
correctly offers the deeper scan that can re-ask its unanswered index.

### 9. Nothing is stored, and no version is taken

`inconclusive` is transient on `WalletScan` and on a `ChainWalk`; no Dexie
store, backup member or schema version changes, and `docs/design/schema-versions.md`
is untouched (ADR-0019). `Source` gains no status and no per-chain field: the
refusal lives in `lastError`, the coverage is derived from committed rows, and
`sourceSchema` is unchanged.

## Consequences

- **One answerable address is no longer the wallet's fate.** A run that observed
  anything reports `active` with a stamped `lastSyncedAt`, its rows committed,
  the refusal named on the row, and the receipts its outputs produce.
  `apps/web/src/lib/chain/wallet-scan.test.ts` holds the committed rows, the
  inconclusive counts, the chain whose address write failed, the both-chains
  refusal, the named code, the skipped address's outputs and the attempt counts;
  `packages/core/src/wallet/walk.test.ts` holds the fourth state and the empty
  walk; `packages/core/src/chain-state/produce-unpaired.test.ts` holds the
  pairing exclusion in both directions;
  `apps/web/src/lib/wallet-scan-run.test.ts` holds the `active` + `lastError`
  stamp and the receipts pass over a partial walk;
  `apps/web/src/hooks/use-source-intake.test.tsx` holds the intake keeping such a
  wallet; `apps/web/src/app/(app)/sources/_lib/sources.test.ts` holds
  `hasNoUsedAddresses`; `source-list.test.tsx` and
  `wallet-descriptor-form.test.tsx` hold the row's two sentences, the fourth
  boundary copy and the stopped headline; and `apps/web/playwright/sources.spec.ts`
  holds the row with its refusal and its partial totals under `?walletRefusal=1`.
- **The totals understate, and every surface says so.** A refused address's
  outputs are absent from the figures, and the row and the deeper answer state
  the lower bound instead of a completeness claim. Nothing repairs the gap; the
  deeper scan re-asks the address, and a later scan that answers merges into the
  same rows.
- **ADR-0042's premise narrows to the runs that observed nothing.** An errored
  wallet still has no rows, because a run that committed none wrote none; a
  wallet whose walk partly answered is `active` and its rows are the evidence,
  so the pairing pass reads them and reaches ADR-0042's answer unchanged.
- **The load is unchanged in shape.** A stopped chain asks no more addresses
  than the limit allowed, and the retry adds at most one call per transient
  refusal; no wait, window or budget is invented, and the caps still stop an
  address at one call.

## Non-goals

- Walking past an unanswered address inside a chain: ADR-0031's gap proof is
  what a skipped index would destroy.
- A `partial` source status, a stored per-chain refusal field, or any Dexie
  version: the ticket's Out of scope and ADR-0019.
- A Home warning of its own for a partial scan: the refusal is the row's through
  `lastError`, and ADR-0044 scopes `syncError` to `status: "error"`.
- Retrying beyond two attempts, or any client-invented wait (ADR-0029).
- Raising either upstream cap or remapping the caps to other codes (#191), the
  relay-side page walk (#263), and progression past the walk's depth (#216).
