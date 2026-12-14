# ADR-0116: A stale statement-lag check warns and the total reads counted holdings at the head rate

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-14
- Issues: #628
- Reads: ADR-0112 (the unexplained exclusion and its warning; Decision 3's
  silence clause superseded here for one population only), ADR-0109
  Decisions 1 and 4 (explained corrections as virtual outflows, and the two
  dormancy guards), ADR-0111 Decisions 1–2 (plural, source-agnostic
  corrections; overlap refusal), ADR-0107 (Home struck in the display
  currency, breakdown rows summing to the headline), ADR-0034 (the head
  usable price point as reference time and `valueMinorOf` floor arithmetic),
  ADR-0085 §§3–4 (the compared figure and the `sourceId`-keyed record),
  ADR-0044/ADR-0099 (per-source warning rows), `docs/design/field-lists/home.md`
  Portfolio card, Portfolio breakdown and Portfolio warnings
- Answers/adds to: ADR-0112 Decision 3's "dormant records stay silent" clause,
  for the ledger-mismatch population of Decision 3 below only and by name.
  No accepted record is edited.

## Context

ADR-0112 counts an unexplained difference from `checkedAt` onward, and
ADR-0109 counts an explained correction from its latest candidate receipt
onward — but the three headline walks (`valueSeries`, `unrealisedGain`,
`composePortfolio`) advanced only to the head price timestamp. A check made
after the last price tick therefore changed nothing on Home until the next
tick: the breakdown still counted the excluded sats while the warning said
they were not counted, and the card's total was the chart's last
point-in-time point. Separately, ADR-0112 Decision 3 kept every dormant
record silent. One dormancy cause is invisible under that silence: the
stored `ledgerSats` no longer matches the log, so the record can never
apply, yet nothing told the person the check itself was stale. This record
makes an applied lag instant bite at once, re-sources the card total to the
counted holdings at the head rate, and warns for that one stale population.

## Decision

1. **An applied lag instant newer than the head applies at once.** The
   final walk of `valueSeries`, `unrealisedGain` and `composePortfolio`
   advances to `max(head timestamp, latest applied lag instant)` — an
   exclusion's `checkedAt` (ADR-0112 Decision 1) or an explained
   correction's latest candidate receipt (ADR-0111) — instead of stopping
   at the head. Ordinary events between the head and that instant are
   walked into the counted lots, exactly as events before the head are.
   Historical value-series points stay point-in-time: no synthetic point is
   published at the lag instant, points before the check are unchanged, and
   the chart's last point and the range change's right edge still end at
   the head price point. With no usable price point the readings are
   exactly as before (holdings and gain `null`, breakdown empty).
2. **The card total is counted holdings × head rate.** The Total value is
   `DerivedPortfolioSnapshot.totalValueMinor`: the counted holdings struck
   at the head usable price point's rate with ADR-0034's floor arithmetic
   (the figure `unrealisedGain` already strikes as its `valueMinor`), never
   `points.at(-1).valueMinor`. It coincides with the chart's last point
   when no lag instant passes the head, and until the next price tick it
   may differ from that point — the accepted cost of Decision 1. It reads
   `Portfolio.unavailable` exactly when no usable price point is read
   (holdings none, or no point in the window), as the chart reading did.
   Breakdown rows still sum to it in sats and in minor units (ADR-0107),
   over the counted lots, with no observed total summed (ADR-0112
   Decision 4).
3. **A ledger-mismatch-dormant record with a positive stored difference
   warns as stale; every other dormancy stays silent.** For a stored
   exchange source (kind neither `wallet` nor `manual`, ADR-0112
   Decision 3's population) holding a reconciliation record where no
   statement landed after `checkedAt`, the stored difference
   `ledgerSats − (currentSats + Σ stacks[].sats)` is positive, and the
   log's current open-lot sats no longer equal stored `ledgerSats`, Home
   produces one warning of the new kind `statementLagStale`: `id`
   `statement-lag-stale-${sourceId}`, `sourceId` the source's id, `label`
   its current `Source.label`, `count` null, `sats` null, `checkedAt` the
   record's check instant, target `/sources`. Its copy interpolates
   `{label}` and the `Intl`-formatted `{checkedAt}` only — no sats figure
   and no claim the sats are not counted, because in the stale case they
   are counted. It is derived at read, produced independently of a usable
   price point, and clears when a fresh check replaces the record
   (ADR-0085 §4); nothing is stored. A record dormant because a statement
   landed after `checkedAt` warns never, even when the ledger figure also
   moved; a never-positive difference, a `wallet`/`manual` source, a
   record-less source and a still-matching record warn never. This
   supersedes ADR-0112 Decision 3's silence clause for this population
   only; statement-landed dormancy stays silent under it.

## What stands, by name

- ADR-0109 Decision 4's two dormancy guards stand: a dormant record applies
  no correction or exclusion, and no difference is recomputed from current
  lots against the stale observed figure. Decision 3 below changes only
  what the ledger-mismatch cause says on Home, never what it applies.
- ADR-0112 Decisions 1, 2 and 4 stand: the unexplained exclusion at the
  observed figure through the shared walk, the period-end gate gating
  matching only with no stacking, and the counted primary figure with rows
  summing over counted lots. Decision 3 stands except for the population
  Decision 3 here names.
- ADR-0111 Decisions 1–2 stand (plural, source-agnostic corrections;
  overlap refusal making a source unexplained), as do ADR-0107's
  rows-sum invariant, ADR-0034's reference time and money rule, and
  ADR-0085 §§3–4 (the compared figure and the record a fresh check
  replaces).

## Rejected alternatives

- **Append a synthetic value-series point at `checkedAt`** — the chart
  would jump at the check instant and the total could stay the last point.
  Refused: ADR-0112 Decision 1 keeps points before the check unchanged,
  and a synthetic point would rewrite the history the chart draws.
- **Warn on every dormant record** — refused: a statement landing after
  the check is the normal, healthy ending of a lag (ADR-0112 Decision 3),
  and warning on it would cry stale over records the statement itself
  superseded.
- **Carry the stored difference as the stale warning's `sats`** — refused:
  the difference was struck against a ledger figure the log no longer
  holds, so naming it as the figure at stake would present a stale number
  as current. `sats` is null.
- **Recompute the exclusion from current lots against the stale observed
  figure** — refused by ADR-0109 Decision 4, which stands: the recomputed
  difference would double-count movements the log recorded after the
  check.

## Consequences

- **The core seam is held by**
  `packages/core/src/accounting/composition.test.ts`'s "headline lots apply
  an exclusion checked after the head price timestamp",
  `statement-lag.test.ts`'s "headline lots apply an explained correction
  whose latest candidate receipt is after the head price timestamp" and
  "names the dormancy cause without changing the guard",
  `value-series.test.ts`'s "points before the check keep point-in-time
  holdings", and `unrealised-gain.test.ts`'s "reads the counted lots when
  an exclusion is checked after the head price timestamp".
- **The web seam is held by** `apps/web/src/lib/portfolio-snapshot.test.ts`'s
  "warns the check is stale when the stored ledger figure no longer
  matches", "warns stale once per source with a distinct id per source"
  and "breakdown and warning agree on counted sats when the check is newer
  than the head price", `portfolio-warnings.test.tsx`'s "renders the stale
  statement-lag copy naming the check date and no sats figure", and
  `portfolio-card.test.tsx`'s "strikes the total from counted holdings when
  the check is newer than the head price".
- **The scenario is held by** `apps/web/playwright/portfolio.spec.ts`'s
  "renders the unexplained statement-lag warning, counted headline and no
  held Strike value together", whose check now lands after the last price
  tick and asserts the card total beside the counted breakdown.
- **The field list states the re-sourced total and the new kind** in
  `docs/design/field-lists/home.md`: the Total value row, the per-row sats
  and rows-sum rows, the `statementLagStale` warning row with its trigger
  and fields, its Warning text and `/sources` target, and the
  `PortfolioWarning` shape row naming its null `sats`.
- **No accepted record is edited.** ADR-0112 stands as written, superseded
  in Decision 3's silence clause for the stale population only, by name.
- **No store, version or persisted shape changes.** The dormancy cause,
  the counted lots and the stale warning are all derived at read over the
  record ADR-0085 already stores; `statementLagStale` joins
  `PORTFOLIO_WARNING_KINDS` and nothing else changes shape.

## Non-goals

- **Automatic reconciliation refresh on Home open** — #619; this record
  reads the stored record as written.
- **Measuring the statement-lag fee allowance** — #620 (ADR-0114 stands).
- **Rewriting historical points, recomputing a dormant difference, and
  warning on statement-landed dormancy** — each refused in the terms above.
