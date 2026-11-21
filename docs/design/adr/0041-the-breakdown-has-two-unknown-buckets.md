# ADR-0041: The breakdown has two unknown buckets, and a pending outflow links to Activity

- Status: Accepted
- Date: 2026-10-26
- Issues: #230
- Reads: ADR-0007 (`pending` is provisional, `unpaired` is a disposal),
  ADR-0019 (nothing is persisted), ADR-0023 (a `Source` is the account, and
  §D3 refuses to remove one that owns events), ADR-0033 (lots are read from
  the event log), ADR-0034 (a stack is valued at the head price point),
  ADR-0037 (one movement may be many events)
- Supersedes: ADR-0033 §"One pure function, one result object"'s sentence that
  "the portfolio breakdown already has an `unknown` bucket for it", and nothing
  else in ADR-0033; and ADR-0023 §D1's clause "`PORTFOLIO_BUCKET_KINDS` follows
  `SOURCE_KINDS` plus `unknown`". Neither record is edited.

## Context

#230 gives Home's breakdown and warnings the data `home.md` recorded as
design-only. `PORTFOLIO_BUCKET_KINDS` carried one non-source member, `unknown`,
and it was under-specified: it could mean "the basis is unknown", "the source is
unknown", or both, and a row cannot say which. ADR-0033 sent a lot with no
source to that bucket, while the ticket's AC 2 reads it as the basis bucket; the
two readings put different sats in the same row.

Two further questions were put to a person on 2026-10-26 and answered before
this change was planned: what the unknown buckets carry, and which screen a
`pendingOutflow` warning links to. This record is those answers, and #230
implements them. Nothing here re-opens a criterion the ticket, ADR-0033 or
ADR-0034 holds.

## Decision

### Two bucket members, and the ambiguous one leaves

`PORTFOLIO_BUCKET_KINDS` is

```ts
[...SOURCE_KINDS, "unknownBasis", "unknownSource"];
```

and `"unknown"` is removed rather than kept beside the two. No producer writes
it after this change, and a dead bucket value is the same defect on the row side
that a warning kind without a producer is on the warning side. The row schema is
otherwise unchanged — `kind`, nullable `sourceId`, nullable `label`, `sats`,
`valueMinor` — and `kind` stays non-nullable: it is a product type with an
invariant to enforce, and the sum type is total without one. No second
discriminator is added beside it.

The bucket kinds reach code in this diff: the `apps/api` demo provider and its
test, the web mock factories, `apps/web/src/lib/db/source-kind.test.ts` and the
breakdown component all move to the new members, and the old value is not
preserved for them.

### Three rules over the open lots at the reference time

The reference time is ADR-0034's head price point, the same lot state
`valueSeries` reports as `holdingsSats`. Precedence is forced by partition, in
this order:

1. **Basis first.** Every open lot with `basisMinor === null`, whatever its
   source, contributes its `satsRemaining` to the single `unknownBasis` row.
   Its population is the recorded basis and not estimability: `status:
   estimated` from `resolveEstimatedBasis` is not a known basis, and a bucket
   whose membership moved when a backfilled price point arrived would make the
   breakdown flicker with the valuation. `coverage.unknownSats` stays the
   caption's figure and is never this bucket's population.
2. **Then source.** A lot with a non-null `basisMinor` whose `sourceId` names a
   stored source contributes to that source's row: `kind` is the stored
   `Source.kind`, `sourceId` its id and `label` the stored `Source.label`. A
   lot's `sourceLabel` is a snapshot taken when the lot opened; the stored row
   is the current name, so the store wins where it exists. A source whose only
   open sats have no recorded basis gets no row.
3. **Then attribution.** The rest are `unknownSource`: one row for the
   `sourceId === null` group, labelled `null`, and one per `sourceId` the store
   no longer holds, labelled with the lot's remembered `sourceLabel`. A stale
   id is legacy or restored data, never removal this code performs: ADR-0023
   §D3 refuses to remove a source that owns events, so a dangling id is data
   restored or written before that rule. When the lots of one stale id remember
   different names, the row carries the remembered label of the lot with the
   greatest `acquiredAt` and, on a tie, the earliest lot in the total order;
   `null` when none remembers one.

Every open lot lands in exactly one row, so `Σ breakdown[].sats` equals
`PortfolioSnapshot.sats` (`holdingsSats` is `Σ lot.satsRemaining`) by
construction, and it is asserted as an invariant over the real derivation.

Each row's `valueMinor` is that row's sats at the head rate in the series'
currency, by ADR-0034's floor rule. The per-row floors need not add up to the
total's floor; the invariant is over `sats`. The row order is deterministic —
source rows ascending by `sourceId` in UTF-16 code-unit order, then the
`unknownSource` rows (the null group first, then stale ids ascending), then the
`unknownBasis` row — so a test can read it and the rows do not move between
renders.

With no usable price point, `sats` is `null` and the breakdown is empty: no row
is emitted with a fabricated or zeroed `valueMinor`. The warnings do not need a
rate and are still produced.

Row identity stays `kind` + `sourceId`: only the `unknownBasis` row and at most
one `unknownSource` row have a null `sourceId`, so a key of
`${kind}:${sourceId ?? "unknown"}` remains unique. The component maps each bucket
kind to its own copy and tests neither `kind === "unknown"` nor "no label means
no basis", so "Unknown basis" is never printed over sats whose basis is
recorded.

### The derivation takes the stored sources

No lot names a kind, so neither a source row's `kind` nor its current label can
be read from the log. `derivePortfolioSnapshot` and `composePortfolio` take one
input object — the log, the price series, the groups and the stored sources — so
a later collection is added in one place; `usePortfolio` adds the sources query
to its data, its pending flag, its error flag and its refetch. A pending or
failed sources read never yields a breakdown.

The rows and the warnings are read at the reference time, which `computeLots`
does not take; ADR-0033 states that no member of its result is time-dependent.
`computeLots` keeps its whole-log signature and the composition walks the log
itself at the head, through the same `orderLog`/`advanceTo`/`summariseLots` seam
`valueSeries` uses.

### One walk member, and the two warnings' populations

`Lots` gains `pendingOutflowEventIds`, accumulated on the same line of
`applyOutflow` that adds to `pendingOutflowSats` and passed through by
`summariseLots`. This is an addition to ADR-0033's result object, in the way
ADR-0037's `movements` is an addition; it supersedes nothing in ADR-0033. It
makes the warning's count the walk's own population rather than a
re-derivation of the reciprocal-counterpart rule from outside `packages/core`.

The snapshot produces one aggregated warning per kind, with `sourceId` and
`label` null:

- `unknownBasis`, counted in open lots whose `basisMinor` is `null`; absent at
  zero, and it disappears when the receipt's basis is recorded;
- `pendingOutflow`, counted in the events the lot walk sums into
  `pendingOutflowSats` — a `pending` `selfTransferOut`, plus a `paired` one
  whose counterpart is missing; group members and `unpaired` outflows are not in
  it — absent at zero.

### Where a `pendingOutflow` warning links

`WARNING_TARGETS.pendingOutflow` is `/activity`, beside `unknownBasis`. Activity
shows the outflow row and carries the detail sheet's pairing and grouping
panels (ADR-0037), so it is the screen that resolves the warning. The cost is
accepted and real: an outflow whose counterparty nothing has found yet has no
candidate to offer there, and the writes that would produce one are on Sources.
A warning renders one link, never two, and none of them routes to `/sources`: a
person sent to Sources cannot see the row they are meant to pair.

### `syncError` leaves the contract

`PORTFOLIO_WARNING_KINDS` is `unknownBasis`, `pendingOutflow`, `backupAge`.
`syncError` had no producer in `apps/web` and #33 — the number the ticket cites
— is a closed epic. Its producer's return is #271, named in
`docs/design/field-lists/home.md`, so the kind returns with a producer rather
than being rendered from a field nothing writes.

## Consequences

- The contract's bucket enum is total: every open lot has a bucket without a
  refinement, and a row can say which kind of unknown it carries.
- The breakdown cannot be derived without the sources store; a second consumer
  of `derivePortfolioSnapshot` must supply it.
- The breakdown is read at the head price point, never over the whole log, so a
  lagging series reports the rows of its reference time.
- Nothing is persisted: no store, no Dexie version, no `schema-versions.md`
  row, and no portfolio value is written. The sources input is a read.
- The declared warning kinds are exactly those `apps/web` produces, and a kind
  without a producer cannot stay declared.
