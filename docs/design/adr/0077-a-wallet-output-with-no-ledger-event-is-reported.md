# ADR-0077: A wallet output with no ledger event is reported

- Status: Accepted
- Date: 2026-11-26
- Issues: #163
- Reads: `packages/core/src/chain-state/unlinked-outputs.ts` (the reading),
  `packages/core/src/chain-state/wallet-spend.ts` (`indexWalletSpendRows`, the
  election the reading reuses), `packages/core/src/chain-state/produce.ts`
  (`isConfirmed`, `decideOutputs`, `produceWalletOutputDecisions`),
  `packages/core/src/contract/index.ts` (`portfolioWarningSchema` and
  `PORTFOLIO_WARNING_KINDS`), `apps/web/src/lib/unlinked-outputs.ts` (the
  population and the label join), `apps/web/src/lib/portfolio-snapshot.ts` (the
  warning's producer), `apps/web/src/hooks/use-wallet-unlinked-outputs.ts` (the
  read), `apps/web/src/app/(app)/_components/portfolio-warnings.tsx` (the copy
  and the stamp), `apps/web/src/app/(app)/sources/_components/source-list.tsx`
  (the row's figure), `docs/design/field-lists/home.md` (the warning row and the
  `sats` field) and `docs/design/field-lists/sources.md` (the wallet row)
- Supersedes: none.

## Context

A wallet scan stores an output and a later pass decides whether it becomes a
ledger event (`produceWalletOutputDecisions`, ADR-0027). Nothing reads back
whether that second step happened for every stored output, so an output the pass
skipped is silently absent from the stack Home values, and the only way that
absence has been found is by reading a diff — #243, #245, #267 and #269 are the
same class.

The comparison cannot be a total against a total. Summing the chain's unspent
outputs and comparing the sum with the ledger's wallet sats disagrees on every
wallet that has change, because a change output deliberately writes no receipt
(ADR-0036) — a false warning on ordinary data. Two totals agree only when the
same candidate rule is applied to both sides, and at that point the honest test
is the per-output one. The oracle is therefore coverage: every stored output the
producer should have decided carries a `linkedEventId` that resolves to a
stored event. The sats are the figure the warning reports, not the test it runs.

The reading also cannot claim the chain-side set is complete. It is handed
stored rows and never an `Address`, a `WalletScan` or a `Source`, so a walk that
stopped at its address limit (ADR-0031, ADR-0038) leaves the stored set short of
the chain and this reading cannot know it. What it compares is what the walk
stored.

## Decision

### 1. One pure reading over the rows it is handed

`deriveUnlinkedOutputs({outputs, events, deletedEventIds}): UnlinkedOutputs[]`
lives in `packages/core/src/chain-state`, beside `deriveUnderivedSpends`, and
carries one entry per wallet id it finds in the rows: `{walletId, count, sats}`,
`count` the number of undecided outputs and `sats` their summed `valueSats`.
Both are non-negative integers, and a wallet with no undecided output produces
no entry at all — never a zeroed row (ADR-0041). The reading writes nothing, so
it is ADR-0003's reconciliation record and not a ledger event, and `packages/core`
gains no store, DOM or browser dependency (ADR-0004, ADR-0006).

### 2. The six rules, in the order the reading applies them

For each stored utxo of a wallet:

| Row | Rule | Why |
| --- | --- | --- |
| `linkedEventId !== null`, and a stored event holds it | decided, not counted | the producer wrote that entry |
| `linkedEventId !== null`, and a `deleted-events` tombstone holds it | decided, not counted | the entry was written and then deleted by the person (ADR-0062) |
| `linkedEventId !== null`, and neither holds it | reported | the producer linked to an event that is not there; nothing clears the link, because `observeUtxo` carries it forward and `findUtxosByLinkedEvent` has no production caller (ADR-0063) |
| `linkedEventId === null`, and the chain has not confirmed it | not reported | the producer decides confirmed outputs only; an unconfirmed output is its ordinary silence, and reporting a mempool output would be the false warning this record exists to avoid (ADR-0027) |
| `linkedEventId === null`, and its `txid` is a transaction the wallet spent its own stored outputs from | not reported | that output is change, and the pass writes no receipt for it by decision (ADR-0036) |
| `linkedEventId === null`, otherwise | reported | no receipt was written, and nothing entitled the pass to skip it |

The change exclusion is the producer's own election, not a second statement of
ADR-0036's rule: `indexWalletSpendRows(outputs, walletId).spentRowsByTxid` is the
same membership `decideOutputs` builds as `walletSpendTxids`, and `isConfirmed`
is exported from `produce.ts` so the reading calls the producer's predicate
rather than copying it (CONTRIBUTING §4.11). Rule 5 is safe because the pass
links every receipt it writes: `applyDecision` sets `linkedEventId` in the same
transaction (`apps/web/src/lib/db/wallet-receipts.ts`), so a null link means no
receipt was written, never a receipt written without a link.

### 3. An ambiguous candidate set is reported

The producer has a third silence: when two or more pending outflows are
candidates for one output it writes nothing (ADR-0027), and the next pass may
decide the output differently. That set falls to the last row of §2 and is
reported. This is the one judgement the reading takes, and it is deliberate: the
log genuinely holds no event for that output, the count and the sats are the
figure at stake, and Activity's pairing is where a person clears it. A rule that
excluded the ambiguous set would need the reading to re-run the candidate rule
over events, timestamps and tolerances — a second copy of the producer, which is
what this record refuses.

### 4. One warning per wallet source, carrying its current label

`deriveWalletUnlinkedOutputs` in `apps/web/src/lib/unlinked-outputs.ts` filters
the population to `kind === "wallet"` and `status === "active"`, calls the
reading over the stored chain state, and joins each entry's `walletId` to its
stored source's current `Source.label` — ADR-0044's producer pattern, so a
renamed source renames its warning. `derivePortfolioSnapshot` maps each entry to
one `walletUnlinkedOutput` warning: `id` `wallet-unlinked-${sourceId}`,
`sourceId` and `label` from the entry, `count` and `sats` from the entry. The
kind joins `PORTFOLIO_WARNING_KINDS` and `WARNING_TARGETS` maps it to
`/sources`. No source produces more than one such warning, and no source with
nothing undecided produces one.

### 5. One new field on the warning, and what a null means

`portfolioWarningSchema` gains exactly one field, `sats`: a required, nullable
integer. `walletUnlinkedOutput` writes its summed `valueSats`; every other kind —
`unknownBasis`, `pendingOutflow`, `backupAge`, `syncError`, `underivedSpend` —
writes `null`, because no figure is at stake for it. The field is required, not
optional: a producer that omits it fails `portfolioWarningSchema.parse`, which
`packages/core/src/contract/index.test.ts` holds. A `0` is a figure and a `null`
is an absence, as ADR-0043 states for every other amount.

### 6. The instant comes from the source's own stamp, and never from a period

The warning names when the wallet was last scanned, and the instant is
`Source.lastSyncedAt`, read by the component from the stored sources it is
handed and formatted as a past instant. A `null` stamp renders
`Portfolio.warnings.walletUnlinkedOutputNeverSynced`, never a zero age. No second
schema field carries the stamp: AC 4 permits one nullable integer, the Sources
row already states the same stamp in the same words, and a copy of it in the
warning would be a second place to drift.

### 7. Three states are "unknown", never "verified"

The reading emits nothing for a wallet that has stored no `addresses` or `utxos`
rows, whose `Source.status` is `"syncing"` (the state `beginWalletSource` writes
before its first scan), or whose last walk failed (`status: "error"`).
`WalletScan.status` is not stored, so the gate is the stored source status and
nothing else. No row and no copy claims a wallet is verified: absence of the
warning means only that this reading found nothing to report, and the copy names
no completeness of the chain-side set — a walk that stopped at its address limit
still reports what it stored (ADR-0031, ADR-0038, and §1).

### 8. The Sources row states the same figure

The Sources screen builds a `Record<sourceId, {count, sats}>` from the same
derivation and passes it to `SourceList`, whose wallet row renders
`Sources.wallet.row.undecided` only when the count is above zero. Home's warning
and the row therefore read one function, and cannot disagree.

### 9. The read is a query key, and nothing new is written

`useWalletUnlinkedOutputs` composes the queries that already exist for the stores
it reads — `sources.all`, `wallets.chainState`, `ledger.allEvents` — plus one new
key, `QUERY_KEYS.ledger.deletedEvents = ["ledger","deleted-events"]`. No
invalidation site is added: a scan already invalidates `sources.all` and
`wallets.all`, an intake also `ledger.all`, and a delete invalidates `ledger.all`
through `useInvalidateLedger`, whose prefix matches the new key (ADR-0054). The
seam asserts a `queryKey`, never a call count.

Nothing is stored. There is no Dexie store, no backup member and no schema
version for the figure; ADR-0026 makes chain state derived and disposable, and
`docs/design/schema-versions.md` is unchanged at version 9.

## Consequences

- **A silently skipped output is now visible.** Home renders one
  `walletUnlinkedOutput` warning per active wallet source with something at
  stake, naming the source, the count and the sats, and linking to `/sources`;
  the wallet's own Sources row states the same count and figure. Both are
  derived at read from the stored rows, so a scan, a delete or a reload moves
  them without any write of their own.
- **A declared kind has a producer.** ADR-0041's rule holds: the kind cannot stay
  in `PORTFOLIO_WARNING_KINDS` without one, and
  `apps/web/src/app/(app)/_lib/portfolio-warning-producers.test.tsx` proves the
  producer exists by iterating the declared list.
- **The warning is not a repair.** Nothing inserts a missing event, rewrites a
  link or clears a tombstone. A person reaches Activity to pair an ambiguous
  outflow, and a Strike balance is not part of this check: reconciling a Strike
  source against `/v1/balances` needs the app's first exchange integration and
  stays out of scope on the ticket.
- **Evidence.**
  `packages/core/src/chain-state/unlinked-outputs.test.ts` holds the reading's
  six rules, the two-wallet grouping and the purity claim;
  `packages/core/src/contract/index.test.ts` holds the `sats` field's refusal;
  `apps/web/src/lib/unlinked-outputs.test.ts` holds the population, the label
  join and the three unknown states;
  `apps/web/src/hooks/use-wallet-unlinked-outputs.test.tsx` holds the read and
  the delete's re-read of the tombstones through `ledger.all`;
  `apps/web/src/lib/portfolio-snapshot.test.ts` holds the one-warning-per-entry
  producer; `apps/web/src/app/(app)/_components/portfolio-warnings.test.tsx`
  holds the two copies and the stamped instant;
  `apps/web/src/app/(app)/sources/_components/source-list.test.tsx` holds the
  row's figure and its absence at zero; and
  `apps/web/playwright/wallet-unlinked.spec.ts` holds the Home warning, its
  target, the Sources row and both figures across a reload.
