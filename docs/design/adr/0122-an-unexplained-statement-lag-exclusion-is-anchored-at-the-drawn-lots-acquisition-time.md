# ADR-0122: An unexplained statement-lag exclusion is anchored at the drawn lots' acquisition time

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-18
- Issues: #716
- Reads: ADR-0112 (the unexplained exclusion at the observed figure), ADR-0116
  (the final walk to the latest applied lag instant and the counted-holdings
  total), ADR-0109 (the shared-walk virtual outflow and the explained anchor),
  ADR-0111 (plural, source-agnostic corrections), ADR-0034 (the head price
  point as reference time and the floor minor-unit rule), ADR-0085 (§§3–4,
  §8: the compared figure and the `sourceId`-keyed reconciliation record),
  `docs/design/glossary.md` Range change and Statement lag,
  `docs/design/field-lists/home.md` Portfolio card, Portfolio breakdown and
  Portfolio warnings
- Answers/adds to: ADR-0112 Decision 1's `checkedAt` anchor, "from `checkedAt`
  onward" and "points before the check unchanged" clauses, and ADR-0116
  Decision 1's historical-points sentence, for unexplained exclusions only
  and by name. No accepted record is edited.

## Context

ADR-0112 counts an unexplained exchange difference at the observed figure
through a virtual outflow of the source's oldest lots at the record's
`checkedAt`, and ADR-0116 leaves historical value-series points before the
check unchanged while the headline walks advance to `max(head, latest applied
lag instant)`. A fresh reconciliation check re-stamps `checkedAt` without
changing `ledgerSats` or the observed figure. When that check lands inside the
selected range, the virtual outflow appears between the range's two endpoints:
a point before `checkedAt` carries the full ledger lots, a point on or after
it carries the counted lots, and the difference is booked as a loss even
though no bitcoin moved. On Home a constant 0.52599348 BTC stack read
Change over range −2.69% while Bitcoin's price change was −0.49%.

The difference is not a movement of the drawn lots; it is a read-time
reconciliation of sats the source already held. Anchoring the exclusion where
the source's oldest drawn lots were acquired makes the excluded sats absent
from every point that holds those lots, so refreshing `checkedAt` moves no
point and the range change counts the same holdings at both endpoints.

## Decision

1. **An unexplained exclusion applies at the drawn lots' acquisition time.**
   Its virtual outflow in the shared walk is anchored at the latest
   `acquiredAt` among the oldest source lots its FIFO draw consumes (`sats`
   drawn from that source's oldest open lots at `checkedAt`). A multi-lot draw
   anchors at the latest acquisition among the lots drawn; a shortfall beyond
   the source lots available at `checkedAt` draws the lots actually consumed,
   anchors among those, and lands the remainder in `unbackedSats`, inventing
   no sats. The anchor is derived at read in
   `resolveStatementLagCorrections` from the log and transfer groups; nothing
   stored or transported changes (`StatementLagExclusion` keeps its fields,
   carries no candidate lots, and is never persisted). The exclusion still
   persists nothing, realises no P&L and fires no `pendingOutflow` warning.
2. **Points before the drawn lots' acquisition keep point-in-time holdings;
   points on or after it count the excluded sats as not held.** A refresh that
   changes only `checkedAt` while the FIFO draw consumes the same lots leaves
   every value-series point and `rangeChange` identical, including when the
   check is newer than the head price point. No synthetic point is published
   and the range change's right edge stays at the head. After the drawn lots
   are acquired a constant stack reads the head-price change for every range
   whose window starts at or after the anchor, even when `checkedAt` lies
   inside that window.
3. **The final-walk upper bound and every other statement-lag rule stand.**
   The headline walks of `valueSeries`, `unrealisedGain` and `composePortfolio`
   still advance to `max(head, checkedAt for an exclusion, latest candidate
   receipt for an explained correction, anchor)`, so ordinary events between
   the head and the check remain walked and the headline total, unrealised
   gain/coverage, counted breakdown rows and the `statementLagUnexplained`
   warning read the observed figure exactly as ADR-0112 and ADR-0116 left them.
   `checkedAt` remains the check date for dormancy, the warning and the row's
   observed pair; it is not the unexplained exclusion's applied instant. An
   explained correction keeps its latest-candidate-receipt anchor, its
   period-end gate and its overlap refusal, and excludes any exclusion for the
   same source. Headline Total value stays counted holdings struck at the head
   rate, breakdown rows still sum to it, and the warning and row copy stay as
   they were.

## What stands, by name

- ADR-0112 Decisions 2–4 stand entire: the period-end gate gates matching
  only, nothing stacks on an applied correction, the `statementLagUnexplained`
  warning carries the uncounted difference and the check date, and the
  breakdown primary figure is counted with `uncountedSats` beside the observed
  pair. Decision 1's "A shortfall beyond the lots open at `checkedAt` lands in
  `unbackedSats`", no-persistence, no-realisation and no-provenance clauses
  stand; its `checkedAt` anchor, "from `checkedAt` onward" and "points before
  the check unchanged" clauses are superseded for unexplained exclusions only.
- ADR-0116 Decision 1's final-walk upper bound to `max(head, latest applied
  lag instant)` stands, as does Decision 2 (the card total is counted holdings
  struck at the head rate) and Decision 3 (the stale ledger-mismatch warning).
  Decision 1's "points before the check are unchanged" historical-points
  sentence is superseded for unexplained exclusions only.
- ADR-0109's shared-walk virtual outflow, candidate rule, shipped allowance
  and two dormancy guards stand; its explained corrections keep the latest
  candidate receipt as their applied instant. ADR-0111's plurality,
  source-agnostic keying and overlap refusal stand. ADR-0034's reference time
  and floor minor-unit arithmetic stand. ADR-0085 §§3–4 and §8 stand: the
  record still is what a check writes, with no new stored field or backup
  member.

## Rejected alternatives

- **Keep the `checkedAt` anchor and hide the check step from value-series
  points after the head** — refused: a check inside any range, not only past
  the head, would still move the range's first endpoint, and hiding the
  outflow at some points would make the series disagree with the header's
  counted figure at the same instant.
- **Store the acquisition anchor on the reconciliation record** — refused:
  the drawn lots are already derivable from the log the record is checked
  against, and ADR-0085 §8 keeps the record's shape unchanged. A stored anchor
  would go stale when a later event or statement changes the lots.
- **Re-anchor explained corrections at their drawn lots' acquisition** —
  refused: ADR-0109 Decision 1 and ADR-0111 anchor an explained correction at
  its latest candidate receipt, which records when the explaining receipt
  landed; this record leaves that population unchanged.
- **Move the headline walk's upper bound to the acquisition anchor** — refused:
  ordinary events between the head and the check would leave the headline,
  gain/coverage and breakdown, reversing ADR-0116 Decision 1's counted-lots
  reading of `checkedAt` for no value-series gain.

## Consequences

- **The core seam is held by**
  `packages/core/src/accounting/statement-lag.test.ts`'s "anchors an
  unexplained exclusion at the acquisition time of the lots it draws, not at
  checkedAt", "draws a shortfall from the lots actually drawn and anchors at
  their latest acquisition" and "headline, gain coverage and breakdown all
  read the counted Strike lots when the difference is unexplained",
  `packages/core/src/accounting/value-series.test.ts`'s "points before the
  drawn lots' acquisition keep point-in-time holdings",
  `packages/core/src/accounting/range-change.test.ts`'s "a constant stack with
  an unexplained exclusion reads the head-price change after the drawn lots
  are acquired" and "keeps the range-change right edge at the head when an
  exclusion is checked after it", and the standing
  `composition.test.ts` / `unrealised-gain.test.ts` check-after-head and
  explained-correction cases.
- **The web seam is held by** `apps/web/src/lib/portfolio-snapshot.test.ts`'s
  "range change matches the price change when an unexplained check falls
  inside the 1D window" and "breakdown and warning agree on counted sats when
  the check is newer than the head price", and
  `apps/web/src/app/(app)/_components/portfolio-card.test.tsx`'s "strikes the
  total from counted holdings when the check is newer than the head price".
- **The scenario is held by** `apps/web/playwright/portfolio.spec.ts`'s "shows
  Change over range matching the Bitcoin price change when an unexplained
  check sits inside the 1D window": at the Desktop Chrome viewport the card
  sits above Breakdown and Warnings, the chart keeps its fixed `h-64` frame,
  holdings, Total value and Breakdown read the observed sats, and the
  `statementLagUnexplained` warning links to `/sources`.
- **The documents state the anchor** in `docs/design/glossary.md` Range change
  and Statement lag, and in `docs/design/field-lists/home.md`'s applied-lag
  instant and per-row sats rows.
- **No accepted record is edited.** ADR-0112 and ADR-0116 stand as written,
  superseded in the clauses named above only, and this record and its index
  row are the only `docs/design/adr/` change.
- **No store, version or persisted shape changes.** The anchor is derived at
  read from the log and the existing record; no Dexie schema version, no
  `.zksats` member and no backup or preference field is added.

## Non-goals

- Counting the Strike difference in the headline again (ADR-0112's observed
  figure stands), recording the missing Strike withdrawal or importing a late
  statement, and flow-adjusting Change over range for real movements.
- Re-anchoring explained statement-lag corrections, changing realised P&L
  corrections, or changing warning and breakdown copy.
