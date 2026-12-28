# ADR-0135: A pending-transfer double-count warning is retained beside the pending-outflow warning

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-28
- Issues: #787
- Reads: ADR-0022 (an inbound Strike row is a pending `selfTransferIn`),
  ADR-0033 (lots are read from the event log), ADR-0037 (one movement may be
  many events), ADR-0041 (the warning model and the `pendingOutflow`
  population), ADR-0046 (a count the view can derive is not stored), ADR-0099
  (the template for adding a warning kind: contract, producer, exhaustive
  target, copy and field-list row), ADR-0113 (an unpaired outflow reopens for
  an amount-matching receipt), ADR-0132 (automatic pairing of pending
  transfers by transaction hash), ADR-0134 (a read-time warning produced with
  no usable price point), and `docs/design/field-lists/home.md` Portfolio
  warnings
- Answers/adds to: ADR-0041 §"One walk member, and the two warnings'
  populations"; ADR-0099 §§1 and 7; ADR-0132's null-hash non-goal. No accepted
  record is edited.

## Context

A pending self-transfer can be represented on both sides before pairing. The
outflow stays in the existing `pendingOutflowEventIds` population, so its sats
are still counted as the person's, while an unresolved inflow opens a
basis-less lot whose sats are also counted. Together they state the same sats
twice, and Home shows only the generic `pendingOutflow` count with no signal
that a second reading exists beside it.

A valid reciprocal pair removes both readings: the inflow opens no lot and the
outflow leaves the pending population. A transfer group claims its inflow and
excludes its members from that population. An unresolved inflow beside a
pending outflow is therefore a derived warning state, and keeping it beside
`pendingOutflow` makes the risk visible without changing any figure or stored
shape.

## Decision

1. **A new portable warning kind, `pendingDoubleCount`, is derived at read.**
   It joins `PORTFOLIO_WARNING_KINDS` after `pendingOutflow`, and
   `PortfolioWarningKind` and `portfolioWarningSchema` accept it.
   `composePortfolio` produces it at the existing composition seam from the
   populations the shared lot walk already computes, and `WARNING_TARGETS`
   maps it exhaustively to `/activity`. `Portfolio.warnings.pendingDoubleCount`
   is the copy key. Nothing about the warning is persisted (ADR-0046,
   ADR-0099 §7).
2. **The two populations must both be non-empty.** The trigger reads the
   existing `pendingOutflowEventIds` population — the same one that drives
   `pendingOutflow` — and the open unresolved inbound lots. An unresolved
   inbound lot is an open lot with `basisMinor === null` whose
   `acquisitionEventId` names a `selfTransferIn` for which the existing
   `opensNullBasisLot` predicate holds: the inflow is neither a transfer-group
   member nor validly paired reciprocally with a counterpart (ADR-0037). A
   validly paired inflow opens no lot, a group member's inflow opens no lot, a
   broken pair's inflow still counts, and null-basis lots opened by other
   events, such as an `unknownBasisAcquisition` with a null `amountMinor`, do
   not count. The warning is absent whenever either side is empty.
3. **One aggregated row carries the inbound-lot figures.** The row has `id`
   `pending-double-count`, `kind` `pendingDoubleCount`, `sourceId` null,
   `label` null, `checkedAt` null, `count` equal to the number of open
   unresolved inbound lots across the whole log, and `sats` equal to their
   summed `satsRemaining`. Partial consumption lowers `sats`; a fully consumed
   lot drops out of both `count` and `sats`. The `count` and `sats` are never
   the pending-outflow count. The warnings do not need a rate, so the row is
   still produced when the breakdown is empty and no usable price point
   exists (ADR-0041, ADR-0134).
4. **The row lives in the existing warning surface.** Home renders exactly one
   row inside the Warnings card, and below `md` inside the existing collapsed
   Warnings disclosure, whose visible summary count includes it; expanding
   reveals the same row and link. No separate banner, new surface, per-lot or
   per-source row is added. `Portfolio.warnings.pendingDoubleCount` names the
   double-count risk and carries the aggregate `count` and formatted `sats`
   (ADR-0041, ADR-0099 §1).
5. **The warning clears at read when either side disappears.** A valid
   reciprocal pair, written manually or by ADR-0132's transaction-hash pass,
   opens no unresolved inbound lot and removes the paired outflow from the
   pending population. A valid transfer group claims its inflow. A pending
   transfer with a null transaction hash keeps both sides pending because
   ADR-0132 provides no automatic pairing fallback for a null hash, so the
   warning remains until the transfer is paired — manually by a person or by
   the wallet-output producer (ADR-0027, ADR-0131) — or grouped.
6. **Nothing is stored and no pairing rule moves.** No stored field, Dexie
   version, `.zksats` backup member or format, ledger event field, pairing
   status or persisted warning record changes (ADR-0046, ADR-0099 §7). The
   change reads the existing log, groups and sources on every read.

## What stands, by name

- ADR-0041's `pendingOutflow` population, figures and copy stand: `pending`
  and `dismissed` outflows and a broken-pair `paired` outflow remain in it,
  while `unpaired`, `disposed` and group-member outflows remain outside it.
  The new warning reads that population as its trigger and leaves it
  untouched.
- ADR-0033's lot opening and consumption rules stand: an unresolved
  `selfTransferIn` opens a null-basis lot, a validly paired inflow opens no
  lot, and partial and full consumption act on `satsRemaining` as recorded.
- ADR-0037's transfer group membership, ADR-0113's reopen rules and ADR-0132's
  transaction-hash automatic pairing and null-hash non-goal stand unchanged.
- ADR-0046's rule that a derived count is not stored, ADR-0099's warning-kind
  template and ADR-0134's read-time production without a usable price point
  stand; this record follows them.

## Rejected alternatives

- **Store the warning, a dismissal or a derived figure** — refused by
  ADR-0046 and ADR-0099 §7: the state is a read-time derivation from the log
  and groups, and storing it would add a shape that can disagree with the
  events and would outlive a repair.
- **Emit per-source or per-lot rows** — refused by ADR-0041 and ADR-0099:
  the risk is an aggregate over the whole log with no subject to name, so one
  aggregated row with null `sourceId` and `label` is the shape.
- **Render a separate banner or new surface** — refused: the ticket places
  the warning in Home's existing Warnings card and collapsed mobile
  disclosure, and a second surface would duplicate the warning list and its
  count.
- **Add automatic pairing for null-hash transfers** — refused by ADR-0132 and
  ADR-0113: a null hash carries no evidence with which to pair, so those
  transfers remain pending for manual pairing or the producer.

## Consequences

- **The core seam is held by** `packages/core/src/accounting/composition.ts`
  and its tests in `packages/core/src/accounting/composition.test.ts`; the
  contract declaration by `packages/core/src/contract/index.test.ts`.
- **The UI seam is held by**
  `apps/web/src/app/(app)/_components/portfolio-warnings.test.tsx` and the
  Playwright cases in `apps/web/playwright/portfolio.spec.ts` and
  `apps/web/playwright/automatic-pairing.spec.ts`.
- **The producer coverage is held by**
  `apps/web/src/app/(app)/_lib/portfolio-warning-producers.test.tsx`.
- **The field list and copy are updated** at
  `docs/design/field-lists/home.md` §Portfolio warnings and
  `apps/web/messages/en.json` with the new row, warning text, warning target
  and the `PortfolioWarning` shape row's warning count and `sats`/`checkedAt`
  semantics.
