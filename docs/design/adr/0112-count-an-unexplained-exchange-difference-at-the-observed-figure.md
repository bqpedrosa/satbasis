# ADR-0112: Count an unexplained exchange difference at the observed figure

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-14
- Issues: #623 (part of #612)
- Reads: ADR-0109 (the explained statement-lag correction this record
  extends and supersedes in Decision 5, for the unexplained case only),
  ADR-0110 (the derived-beside-observed row, superseded in Decision 2 for
  the unexplained case only), ADR-0111 (plural, source-agnostic corrections;
  its restatements of ADR-0109 Decision 5 and ADR-0110 Decision 2 give way
  to the same extent), ADR-0085 §§3–4 and §8 (the compared figure and the
  `sourceId`-keyed record), ADR-0033 (lots read from the event log in one
  shared walk), ADR-0034 §"The estimate is derived, never written",
  ADR-0107 (rows sum to the headline in the display currency),
  `docs/design/field-lists/home.md` §Portfolio breakdown and §Portfolio
  warnings
- Answers/adds to: ADR-0109 Decision 5 and ADR-0110 Decision 2, for the
  unexplained case only and by name. No accepted record is edited.

## Context

ADR-0109 counts an explained difference: when one subset of candidate
wallet receipts explains the gap between the ledger figure and the figure
the exchange reported, a virtual outflow draws the exchange's oldest lots
and headline, gain and breakdown read the corrected lots. When nothing
explained the difference — no candidate subset, two subsets, a gap beyond
the fee allowance, candidates only before the statement period end, no
statement period end at all, or a cross-source overlap refusal under
ADR-0111 Decision 2 — the canonical figures stood untouched and the
warning carried `sats: null`. Home could therefore headline sats the
exchange itself reported it did not hold: Strike at a canonical figure
beside "Observed 0 sats", with the headline including the difference. This
record counts that unexplained difference at the observed figure instead.

## Decision

1. **An unexplained positive difference is excluded at the observed
   figure.** For a non-wallet, non-manual source holding a stored
   reconciliation record (ADR-0085 §4) whose observed figure (`currentSats`
   plus every open Stack, ADR-0085 §3) sits below `ledgerSats`, whose
   record is not dormant (ADR-0109 Decision 4: no statement landed after
   `checkedAt`, and the stored `ledgerSats` still matches the log's current
   open-lot sats for the source), and for which no explained correction was
   applied, the difference `ledgerSats − observed` is drawn from that
   source's oldest lots first at the record's `checkedAt` as a virtual
   outflow in the shared walk (ADR-0033) — exactly how the explained
   correction draws, with the check instant in the latest candidate
   receipt's place. Headline and value series, gain and coverage, and the
   breakdown therefore all read the same counted lots, with the source's
   counted sats at its observed figure from `checkedAt` onward and points
   before the check unchanged. A shortfall beyond the lots open at
   `checkedAt` lands in `unbackedSats` as an explained outflow's does; no
   sats are invented. The exclusion persists nothing, realises nothing,
   fires no stored-event warning (no `pendingOutflow`) and writes no
   provenance (ADR-0034); `realisedPnl` still takes no correction
   (ADR-0111 Decision 1 stands). Exclusions carry no candidate lots, so
   they never enter `statementPendingSats` and no cross-source subtraction
   can occur.
2. **The period-end gate gates matching only, and nothing stacks.** With
   no statement period end there is nothing to explain (ADR-0109 Decision
   2's matching half stands), but the exclusion still applies: the gate
   never silences it. An applied explained correction for a source
   suppresses any exclusion for that source — the explained amount,
   fee-allowance residual included, is the whole correction. The overlap
   guard (ADR-0111 Decision 2) applies to explained candidates only; a
   source whose correction is overlap-refused is unexplained and is
   excluded from its own lots. A non-positive difference (observed at or
   above the ledger) explains and excludes nothing.
3. **The warning names the uncounted sats.** An unexplained source warns
   under its own kind, `statementLagUnexplained`, with `id`
   `statement-lag-${sourceId}`, `label` the source's current label,
   `count` null, `checkedAt` the record's instant and target `/sources` —
   and `sats` the uncounted difference. Its copy names the label, the
   formatted uncounted sats and the `Intl`-formatted check date, and
   states the sats are not counted in the totals until a statement or a
   fresh check explains them. The explained warning is unchanged: kind
   `statementLag`, `sats` the match's `explainedSats`, "assumed to be a
   statement-lagged movement". Wallet and manual sources, sources with no
   record, dormant records and non-positive differences stay silent.
4. **The breakdown row's primary figure is the counted amount.**
   `PortfolioSourceBreakdown` gains `uncountedSats` — the excluded
   difference for the row's source, `0` where none applied. Where
   `uncountedSats` is positive the primary sats and value are the counted
   lots, marked counted rather than canonical (ADR-0110 Decision 1's
   canonical label, which would be ambiguous where counted sats can equal
   observed sats), the uncounted difference is named on the row, and the
   observed sats with their check date still show beside it, sats only
   with no observed fiat twin. Where no exclusion applied the row reads
   exactly as ADR-0110 left it. When the counted amount is zero no row
   remains for the source and the difference stands on the warning alone.
   Rows still sum to the headline (ADR-0107), because the primary figure
   is the counted lots; no observed total is summed across sources, and
   record-less sources' observed figures are never summed.

## What stands, by name

- ADR-0109 Decisions 1–4 as scoped here — the virtual outflow in the
  shared walk, the candidate rule and the period-end gate (`Decision 2`'s
  matching half), the chosen allowance and ambiguous-case refusal
  (`Decision 3`), and the two dormancy guards (`Decision 4`) — stand.
  Decision 5 is superseded for the unexplained case only: the canonical
  figures no longer stand untouched and the warning no longer carries
  `sats: null` there. Its wallet-basis clause stands — wallet transfer-in
  lots keep today's estimated price-at-receipt basis, none promoted, no
  provenance written (ADR-0034).
- ADR-0110 Decision 1 stands as scoped by Decision 4 above (the canonical
  mark yields to the counted mark on an excluded row); Decision 2 is
  superseded for the unexplained case only — the primary figure beneath
  the observed pair is now the counted lots, still derived at read, never
  stored and never summed across sources; Decisions 3 (null is absence,
  zero renders) and 4 (dormancy hides nothing on the row) stand.
- ADR-0111 Decisions 1–3 stand (plurality and source-agnosticism keyed by
  `sourceId`, never `kind === "strike"`; the overlap guard over explained
  candidates; `realisedPnl` takes no correction), and Decision 4's
  applied-candidates-only pending mark stands. ADR-0111's restatements of
  ADR-0109 Decision 5 and ADR-0110 Decision 2 — in its "What stands",
  Consequences and Non-goals — give way to the same extent as those two
  Decisions, so no two records conflict.
- ADR-0085 §§3–4 and §8 (the compared figure, the `sourceId`-keyed record,
  a check writes its record and nothing else), ADR-0033 (one shared walk),
  ADR-0034 (the estimate is derived, never written), ADR-0107 (the
  rows-sum invariant over the counted rows), and ADR-0002 (the statement
  is the ledger of record: the exclusion goes dormant when the statement
  the check predates lands, and the statement's own pairing owns the
  movement) stand.

## Rejected alternatives

- **Leave the canonical figures and warn only** — the reading this record
  replaces: Home headlines sats the exchange reports it does not hold,
  and knows their size (the difference) without counting at it. Refused:
  the motivating case showed a headline including over a million sats the
  observed figure was zero for.
- **Synthesise an explained correction from the oldest lots** — dressing
  the exclusion as a `StatementLagCorrection` whose candidates are the
  lots to draw would mark them `statementPendingSats`, subject the
  exclusion to the cross-source overlap guard, and cap it at a match
  rather than the difference. Refused: exclusions carry no candidate lots.
- **Sum observed figures into a headline** — an observed-summed total
  beside the derived book would break ADR-0107's rows-sum meaning and
  assert figures for sources holding no record. Refused: the cap is per
  source with a record, never a summed observed total.

## Consequences

- **The core seam is held by**
  `packages/core/src/accounting/statement-lag.test.ts`'s "headline, gain
  coverage and breakdown all read the counted Strike lots when the
  difference is unexplained", "applies no exclusion on top of an applied
  explained correction for the same source", "the unexplained exclusion
  fires no pending-outflow warning, persists nothing and realises
  nothing", "counts two unexplained sources each at their own observed
  figure" and "applies no unexplained exclusion when the record is
  dormant", beside the explained cases that keep passing as written.
- **The trigger is held by** `apps/web/src/lib/portfolio-snapshot.test.ts`'s
  "excludes the unexplained difference from every figure and carries the
  uncounted sats on the warning", "excludes the difference with no
  statement period end on record", "reads today's figures when the
  unexplained record is dormant", "observed above the ledger changes no
  figure", "excludes a coinbase-kind source through the identical
  unexplained path", "excludes both overlap-refused sources from their
  own lots" and "stays silent and uncorrected for wallet, manual and
  record-less sources"; the words by
  `portfolio-warnings.test.tsx`'s "renders the unexplained statement-lag
  copy naming the uncounted sats and check date" and
  `portfolio-breakdown.test.tsx`'s "breakdown row primary figure is the
  counted amount"; and the motivating case end to end by
  `apps/web/playwright/portfolio.spec.ts`'s "renders the unexplained
  statement-lag warning, counted headline and no held Strike value
  together".
- **The field list states the counted figure and its sources** in
  `docs/design/field-lists/home.md` §Portfolio breakdown and §Portfolio
  warnings, and the shape rows for `PortfolioSourceBreakdown` and
  `PortfolioWarning`.
- **No accepted record is edited.** `git show --stat HEAD --
  docs/design/adr/` names this record and its index row only; ADR-0109,
  ADR-0110 and ADR-0111 stand as written, superseded in the clauses above
  by name.
- **No store, version or persisted shape changes.** No new Dexie version
  and no `.zksats` member: the exclusion is read-time only over the record
  ADR-0085 already stores.

## Non-goals

- **Measuring the fee allowance** — #620; the allowance's shape and the
  dormancy guards are unchanged.
- **Automatic reconciliation refresh** — #619; this record reads the
  stored record as written.
- **Observed above the ledger, observed figures summed for record-less
  sources, basis mapping onto wallet lots, manual claims, new exchange
  API clients, and re-basing `realisedPnl`** — each refused in the terms
  ADR-0109, ADR-0110, ADR-0111 and ADR-0034 already state.
- **Editing ADR-0109, ADR-0110 or ADR-0111** — refused by the append-only
  rule in `docs/design/adr/README.md`; this record supersedes by name
  instead.
