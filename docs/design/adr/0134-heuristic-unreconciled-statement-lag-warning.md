# ADR-0134: A heuristic unreconciled-statement-lag warning is speculative and non-correcting

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-28
- Issues: #785
- Reads: ADR-0033 (lots are read from the event log), ADR-0041 (warning model
  and per-source rows), ADR-0044 (a per-source warning carries the current
  label and links to Sources), ADR-0046 (a count the view can derive is not
  stored), ADR-0075 §1 (`StatementRecord.period` is `{from, to} | null` and
  `to` is the latest dated row), ADR-0085 §§3–4 and §8 (the
  `sourceId`-keyed reconciliation record exists at most once per source and a
  check writes its record), ADR-0099 §§1 and 6–7 (the template for adding a
  warning kind: contract, web-side producer, exhaustive target, copy and
  field-list row), ADR-0102 (basis-less lots are attributed to their source),
  ADR-0109 (the statement-lag candidate rule and the assume-and-label
  limits), ADR-0111/ADR-0112 (the statement-lag warning family and its
  exchange-source population), ADR-0116 (the `statementLagStale` warning and
  read-time production independent of a usable price point), ADR-0133 (the
  24-candidate cap and ledger-mismatch dormancy apply only to existing
  reconciliation records), `docs/design/field-lists/home.md` Portfolio
  warnings
- Answers/adds to: ADR-0109 Decisions 1, 4 and 5; ADR-0085 §8; ADR-0099
  §§1 and 6–7; ADR-0116. No accepted record is edited.

## Context

The existing statement-lag warnings all read a stored reconciliation record: a
`statementLag` or `statementLagUnexplained` warning requires a positive
difference against a record, and a `statementLagStale` warning requires a
record whose ledger no longer matches. A stored exchange source that has
never been reconciled has no record at all, so none of those warnings can say
that its latest statement may predate wallet receipts the ledger holds after
the statement's period end. The person sees basis-less wallet lots with no
hint that the exchange statement they imported may simply lag them.

The candidate reading already exists in ADR-0109: wallet-source lots with no
known basis (`basisMinor === null`) received after the exchange source's
latest statement period end. For a source with no reconciliation record there
is no difference to compute and no correction or exclusion to apply, so the
reading can only be a heuristic warning — speculative, non-correcting and
derived at read.

## Decision

1. **A new portable warning kind, `statementLagUnreconciled`, is derived at
   read.** `PORTFOLIO_WARNING_KINDS`, `PortfolioWarningKind` and
   `portfolioWarningSchema` accept the kind; `WARNING_TARGETS` maps it
   exhaustively to `/sources`; and `derivePortfolioSnapshot` produces it
   web-side with no stored schema, backup member or record change. Nothing in
   this warning is persisted (ADR-0046, ADR-0099 §7).
2. **One row per qualifying unreconciled exchange source.** The population is
   a stored source whose kind is neither `wallet` nor `manual` that has at
   least one statement record with a non-null `period.to`, has no
   reconciliation record at all for that `sourceId`, and has at least one open
   (`satsRemaining > 0`) basis-less (`basisMinor === null`) wallet-source lot
   acquired strictly after that source's latest non-null statement period end.
   The row carries `id` `statement-lag-unreconciled-${sourceId}` (distinct per
   source), `kind` `statementLagUnreconciled`, `sourceId` the source's stored
   `id`, `label` the stored source's current `Source.label`, `count` null,
   `sats` the summed `satsRemaining` of exactly those candidate lots, and
   `checkedAt` null because no reconciliation check exists. It is absent for a
   `wallet` or `manual` source, for any source with a reconciliation record
   even a zero, negative, stale or dormant one, for a source with no statement
   period end, and for a source with no candidate lot acquired after its
   latest period end.
3. **The warning is speculative and non-correcting.** It changes no snapshot
   figure — total value, sats, cost basis, gain, breakdown rows or realised —
   applies no correction, exclusion or virtual outflow, computes no difference
   or allowance, and writes or alters no reconciliation or statement record.
   ADR-0133's 24-candidate cap and ledger-mismatch dormancy govern existing
   reconciliation records and the matching walk, not this heuristic, which
   reads only statement and reconciliation existence plus the candidate lots.
   Copy renders `Portfolio.warnings.statementLagUnreconciled` with `{label}`
   and `{sats}` only, no check date, describing the unreconciled sats after
   the latest statement and pointing at Sources.

## What stands, by name

- ADR-0109 Decisions 1, 4 and 5 stand: the correction is a virtual outflow in
  the shared walk, a dormant record applies nothing, and the assume-and-label
  limits hold. This warning adds a speculative read-time row beside them and
  corrects nothing.
- ADR-0085 §§3–4 and §8 stand: a source has at most one reconciliation record
  and a check writes its record and nothing else. This warning only tests
  whether a record exists and creates none.
- ADR-0111/ADR-0112's unexplained and explained warning populations stand;
  they require a stored record, while this kind requires its absence, so the
  warning families do not overlap.
- ADR-0116's `statementLagStale` warning and web-side read-time production
  stand; the new row follows the same read-time seam.
- ADR-0133's candidate cap and ledger-mismatch dormancy stand for
  `matchStatementLag`, `resolveStatementLagCorrections` and existing records;
  the heuristic reads the plain candidate rule without a cap.

## Rejected alternatives

- **Reuse an existing statement-lag kind without a record** — refused: every
  existing kind carries a check date (`checkedAt` non-null) and a difference
  or stale ledger reading; an unreconciled source has none, so a distinct
  kind makes the null check date and speculative meaning explicit.
- **Apply a correction or exclusion from the candidate lots** — refused:
  without a reconciliation record there is no observed figure or difference
  to justify a correction, and ADR-0085 §8 reserves record writing to a
  check. The warning only labels the possibility that the statement lags.
- **Store the warning or a dismissal** — refused by ADR-0046 and ADR-0099 §7:
  the reading is derived from stored sources, statements, lots and
  reconciliation existence on every read, so it clears when a statement or a
  reconciliation record lands.

## Consequences

- **The contract and core seam is held by**
  `packages/core/src/contract/index.test.ts`'s "declares the warnings with
  producers, the sync error and a short walk among them" and "accepts each
  declared warning kind", beside `PORTFOLIO_WARNING_KINDS` in
  `packages/core/src/contract/index.ts`.
- **The web seam is held by**
  `apps/web/src/lib/portfolio-snapshot.test.ts`'s "warns an unreconciled
  exchange source whose latest statement period end precedes an open
  basis-less wallet lot", "produces one unreconciled warning per qualifying
  source with a distinct id", "sums only the remaining sats of candidate
  basis-less wallet lots acquired after the period end", "keeps the
  unreconciled warning silent for any reconciliation record and for wallet or
  manual sources", "keeps the unreconciled warning silent without a period
  end or without a later basis-less wallet lot" and "keeps every snapshot
  figure unchanged by the unreconciled warning";
  `apps/web/src/app/(app)/_components/portfolio-warnings.test.tsx`'s "renders
  the unreconciled statement-lag copy with the label and summed sats and
  links to Sources" and "counts the unreconciled statement-lag warning in the
  collapsed disclosure and reveals it on expansion"; and
  `apps/web/playwright/portfolio.spec.ts`'s "warns an unreconciled exchange
  statement after the latest period end and counts it in the mobile Warnings
  disclosure" and "shows no unreconciled statement-lag warning when no wallet
  receipt follows the period end".
- **The field list is updated** at `docs/design/field-lists/home.md`
  §Portfolio warnings with the new row, Warning text entry, Warning target
  entry and the `PortfolioWarning` shape row's twelve-warning count and
  `sats`/`checkedAt` semantics.
