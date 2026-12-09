# ADR-0096: ADR-0031's summary bullet is superseded by the boundary state

- Status: Accepted
- Date: 2026-12-09
- Issues: #545, #527
- Reads: ADR-0031 (the bullet and the decision it bounds), ADR-0084 (the record
  that put the boundary state on the row, and what its `Issues:` line names),
  ADR-0078 (`boundaryStateOf`'s third argument and `inconclusive`), ADR-0026
  (chain state is derived) and ADR-0029 (the walk's stored rows are the addresses
  it queried), `apps/web/src/lib/wallet-summary.ts`,
  `packages/core/src/wallet/walk.ts`,
  `apps/web/src/app/(app)/sources/_components/source-list.tsx`,
  `docs/design/field-lists/sources.md`, `apps/web/src/lib/wallet-summary.test.ts`
  and `apps/web/src/app/(app)/sources/_components/source-list.test.tsx`
- Supersedes: one bullet of ADR-0031, and only its second sentence. Nothing in
  ADR-0031 is edited, and no rule it states moves.

  1. ADR-0031 §Consequences, the fourth bullet
     (`docs/design/adr/0031-a-walk-that-has-not-proven-its-gap-offers-the-deeper-scan.md:59-60`):

     > `gapProven` and `boundaryUsed` were two names for different questions; the
     > summary now carries the one its consumer asks.

     "the summary now carries the one its consumer asks" is displaced by
     §Decision's "the summary carries two answers, not one". The bullet's first
     sentence — `gapProven` and `boundaryUsed` ask different questions — stands,
     and so does the rest of ADR-0031: §Decision `:28-42` (the control follows the
     gap, and the state is derived rather than persisted), its §"Nothing is
     offered at the deeper scan's own limit" (`:44-49`) and its other three
     §Consequences bullets.

## Context

ADR-0031 replaced `boundaryUsed` with `gapProven` in `WalletChainSummary` because
the two answered different questions: `boundaryUsed` asked whether the walk's last
address was used, `gapProven` asks whether twenty stored unused addresses settle
the walk, and the deeper scan exists for the second question. Its §Decision
(`:30-34`) says so: "`gapProven` replaces `boundaryUsed`, which nothing outside
the summary read".

That is a true statement about the change that wrote it, and the fourth
§Consequences bullet states the consequence as though it were the end of the
story: the summary carries "the one its consumer asks". It no longer does. The
Sources row asks the boundary question as well — which of the three finished
boundaries the walk stopped on — and it reads it off the same summary.

ADR-0084's §"Two surfaces, and both clear themselves" puts it there: "The
**Sources row**, per chain: the depth walked, the boundary state, the coverage
claim's own 'as of', and the press while the chain is unproven"
(`docs/design/adr/0084-a-wallets-range-extends-by-a-batch-and-a-sync-costs-its-usage.md:100-102`).
ADR-0084's `Issues:` line names ADR-0031's §"Nothing is offered at the deeper
scan's own limit" (`:6-7`) and its third §Consequences bullet, "The deeper scan is
offered while it can change the answer and not after" (`:8-10`), and not this
bullet. So the fourth bullet still reads as though the summary carried one
answer, and the tree has carried two since ADR-0084 landed.

The log is append-only (`docs/design/adr/README.md`), so the correction is a
record that quotes the bullet, in ADR-0082's shape. The current specification
already states the state as a property of the row: `docs/design/field-lists/sources.md:45`
gives the coverage row "per chain: the depth walked and the boundary
(`Sources.wallet.coverage.chain`)", and `:351-355` states that coverage and
freshness are separate claims.

## Decision

### The summary carries the state beside `gapProven`

`WalletChainSummary` carries `boundaryState: ChainBoundaryState`
(`apps/web/src/lib/wallet-summary.ts:17`) beside `gapProven: boolean` (`:18`).
The two are derived together from the chain's stored rows:
`boundaryState: boundaryStateOf(gap.gapProven, last?.used ?? false, false)`
(`:92`), where `gap` is `storedGapState(chainAddresses)` and `last` is the chain's
last stored address. The summary therefore answers both questions, and the
sentence "the summary now carries the one its consumer asks" is superseded by the
summary carrying two.

### `boundaryUsed` survives as the electing parameter, never as a summary field

`boundaryUsed` is not a `WalletChainSummary` field. It is `ChainWalk.boundaryUsed`
(`packages/core/src/wallet/walk.ts:30`), set by `completedChainWalk` from the
walk's own last address (`:156`) and carried on the finished walk (`:165`), and it
is `boundaryStateOf`'s second parameter (`:82`). `boundaryStateOf` (`:80-96`)
answers four states: `complete` when the gap is proven, `inconclusive` when the
walk stopped (ADR-0078 `:71-74`, which added `stopped` as the third argument),
and otherwise `limitReachedBoundaryUsed` or `limitReachedBoundaryUnused` from the
boundary address. The record states the tree's shape, not the ticket's wording:
the summary carries the state derived from `boundaryUsed`, never `boundaryUsed`
itself.

### The row reads the summary's state, the extension answer reads the run's

The Sources row renders the summary's `boundaryState` at
`apps/web/src/app/(app)/sources/_components/source-list.tsx:84`
(`boundary: t(\`wallet.coverage.${summary.boundaryState}\`)`), and the transient
extension answer renders the run's own state at `:112-114`
(`entry.boundaryState`). The first survives a reload because the summary is
derived from stored rows; the second is the walk's answer and is not persisted.
Both are the boundary question, and neither is `gapProven`.

## Consequences

- **The summary's two fields are printed from a fresh checkout.** `sed -n
  '12,20p;85,95p' apps/web/src/lib/wallet-summary.ts` prints `boundaryState`
  beside `gapProven` and the `boundaryStateOf(gap.gapProven, last?.used ?? false,
  false)` derivation.
- **`boundaryUsed` is a parameter and a walk field, not a summary field.** `rg -n
  'boundaryUsed' apps packages` prints `walk.ts`'s field, parameter and set sites
  and the tests that assert them, and no `wallet-summary.ts` line.
- **The four states are the tree's.** `sed -n '75,100p'
  packages/core/src/wallet/walk.ts` prints `boundaryStateOf` and its four
  answers, and `sed -n '71,74p'
  docs/design/adr/0078-a-refused-address-leaves-the-walks-rows-committed.md`
  prints the third argument ADR-0078 added.
- **Two existing cases hold the reading.** `rg -n -e "derives each chain's
  boundary state from its stored rows" -e "states the depth, the boundary and the
  coverage instant per chain" apps/web/src/lib/wallet-summary.test.ts
  'apps/web/src/app/(app)/sources/_components/source-list.test.tsx'` prints
  `apps/web/src/lib/wallet-summary.test.ts:239` and
  `apps/web/src/app/(app)/sources/_components/source-list.test.tsx:246`. The code
  fact this record describes is asserted by those cases; the record's prose is
  the review's (§8.5).
- **The row and the specification already state it.** `sed -n '45p;351,355p'
  docs/design/field-lists/sources.md` prints the coverage row and the "coverage
  and freshness are separate claims" paragraph, and `sed -n '78,90p;105,118p'
  'apps/web/src/app/(app)/sources/_components/source-list.tsx'` prints both
  renderings.
- **ADR-0084 names two other clauses and not this one.** `sed -n '6,10p'
  docs/design/adr/0084-a-wallets-range-extends-by-a-batch-and-a-sync-costs-its-usage.md`
  prints its `Issues:` line naming ADR-0031's §"Nothing is offered at the deeper
  scan's own limit" and its third §Consequences bullet.
- **No accepted record is edited.** `git show --stat HEAD` names this change's
  two added records and their two index rows, and one `git log --oneline -1 --
  <record>` per untouched record prints that record's own author commit: `git
  log --oneline -1 --
  docs/design/adr/0031-a-walk-that-has-not-proven-its-gap-offers-the-deeper-scan.md`
  for ADR-0031 and `git log --oneline -1 --
  docs/design/adr/0084-a-wallets-range-extends-by-a-batch-and-a-sync-costs-its-usage.md`
  for ADR-0084 — one path each, because a single invocation naming several
  prints only the newest commit touching any of them.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh 545` runs the project's gates over the tree this
  record lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Correcting ADR-0031's §Decision sentence at `:31-32` about what its own change
  replaced.** It records what that change did, ADR-0084 supersedes one clause of
  that §Decision and not this one, and `docs/design/field-lists/sources.md:322`
  still cites the row-derived offer rule it states.
- **Re-opening ADR-0084's supersession of the §"Nothing is offered at the deeper
  scan's own limit" or its third §Consequences bullet, or editing ADR-0084's
  `Issues:` line.** Both supersessions stand; this record states the omission
  rather than editing the record that made it.
- **Restating the offer rule, the field list's citations of it, or the coverage
  and freshness split.** ADR-0031's §Decision, ADR-0084 and the field list state
  them, and this record moves only the one summary sentence.
