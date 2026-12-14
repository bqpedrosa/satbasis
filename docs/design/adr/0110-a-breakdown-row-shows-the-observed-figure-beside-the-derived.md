# ADR-0110: A breakdown row shows the observed figure beside the derived

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-13
- Issues: #618 (part of #612)
- Reads: ADR-0002 (the statement is the ledger of record; the API figure is
  enrichment), ADR-0043 (a recorded zero is a figure, not an absent amount),
  ADR-0046 (a count the view can derive is not stored), ADR-0085 §§3–4 (the
  compared figure — `current` plus every open Stack — and the one
  `sourceId`-keyed record carrying `checkedAt`), ADR-0107 (the rows sum to
  the headline in the display currency), ADR-0109 Decisions 4–5 and
  §Non-goals (dormancy guards the correction; the derived book stays
  canonical; the dual-figure decision is handed to #618 by name),
  `docs/design/field-lists/home.md` §Portfolio breakdown
- Answers/adds to: ADR-0109 §Non-goals' "Derived-beside-observed breakdown
  rows (dual figures) — #618, open. The derived book stays canonical here;
  no dual figure is decided." This record takes that decision. Nothing here
  supersedes any clause of ADR-0085, ADR-0107 or ADR-0109: each stands, and
  no accepted record is edited.

## Context

ADR-0085's check stores, per source, the exchange's own figure at the check
instant. Until now Home showed only the derived book, so a person whose
exchange balance and ledger disagreed saw neither the disagreement nor its
size on the screen that carries the headline. ADR-0109 kept the derived
book canonical and left the dual figure undecided; #618 decides it.

## Decision

1. **Two sats figures, derived marked canonical.** A breakdown row whose
   source has a stored reconciliation record shows the derived sats — the
   figure the row shows today — marked canonical, beside the observed sats
   the exchange reported at the last check, labelled with the record's
   `checkedAt`. A row with no stored record shows the derived amount only,
   exactly as today, with no observed figure and no empty slot.
2. **Observed is sats only, derived at read, never stored and never
   summed.** `observedSats` is the record's `currentSats` plus every open
   Stack's sats (ADR-0085 §3), computed when the snapshot is read; no total
   is stored (ADR-0046) and no observed fiat twin rides beside
   `valueMinor`. No observed total is ever summed (ADR-0109 Decision 5
   stands), so the rows-sum invariant over derived sats and `valueMinor`
   (ADR-0107) is untouched.
3. **Null is absence; zero is a figure.** `observedSats` and `checkedAt`
   are both null when no record is stored for the row's source, and both
   present together otherwise. A record observing zero sats carries
   `observedSats: 0` and renders (ADR-0043). The `unknownBasis` and
   `unknownSource` rows carry the null pair: the record dies with its
   source (ADR-0085 §4), so they can never hold one.
4. **Dormancy hides nothing.** The figure shows for any stored record,
   including one whose statement-lag correction has gone dormant
   (ADR-0109 Decision 4): dormancy governs the virtual outflow, not this
   display, and the check date is the staleness label.

## What stands, by name

- ADR-0002 — the derived figure remains the book; the observed figure is
  enrichment beside it, never a second ledger.
- ADR-0085 — the compared figure's definition (§3) and the record's shape
  (§4) are consumed as written; this reading stores nothing new.
- ADR-0107 — every row is still struck in the display currency and the
  derived rows still sum to the headline; observed sats enter no sum and
  carry no fiat twin.
- ADR-0109 — Decision 5 (no observed-summed total) stands and is the reason
  the derived figure is marked canonical; Decision 4's dormancy guards
  govern the correction only, so a dormant record's figure still shows.

## Rejected alternatives

- **Observed fiat beside `valueMinor`** — valued at which rate, and summed
  against what headline, are questions with no answer the book can give:
  the observed figure is a sats count the exchange reported, and a fiat
  twin would invite a second valuation the derived book does not hold.
  Refused: sats only.
- **Hide a dormant record's figure** — dormancy says the statement's own
  pairing now owns the movement; it says nothing about the exchange's last
  reported balance being wrong to show. The check date already labels its
  age. Refused: shown, dated.
- **An observed total in the headline** — summing observed figures would
  put a second, unreconciled book beside the canonical one and break the
  rows-sum invariant's meaning. Refused by ADR-0109 Decision 5.

## Consequences

- **The plumbing is held by**
  `apps/web/src/lib/portfolio-snapshot.test.ts`'s "carries observed sats and
  checkedAt from the stored record onto its source's breakdown row", "a
  record observing zero sats shows zero, not absence" and "rows with no
  record keep today's breakdown exactly", over `composePortfolio`'s
  optional reconciliations input in
  `packages/core/src/accounting/composition.ts`; the rows-sum case is
  `packages/core/src/accounting/composition.test.ts`'s "values every row at
  the display currency's head rate and sums to the headline", which now
  carries observed figures and still sums the derived fields to the
  headline.
- **The rendering is held by**
  `apps/web/src/app/(app)/_components/portfolio-breakdown.test.tsx`'s
  "breakdown row shows derived beside observed with the check date",
  "breakdown row without a reconciliation shows derived only", "breakdown
  row shows no observed fiat beside the derived value" and "a dormant
  record still shows its observed figure with its check date", and the
  store read by `apps/web/src/hooks/use-portfolio.test.tsx`'s "carries a
  stored reconciliation's observed sats onto its source row".
- **The field list states the new elements** in
  `docs/design/field-lists/home.md` §Portfolio breakdown, with their
  sources.
- **No accepted record is edited.** `git diff --stat` over
  `docs/design/adr/` names this record and its index row only; ADR-0085,
  ADR-0107 and ADR-0109 stand as written.
- **No store, version or backup change.** No Dexie version, no `.zksats`
  member and no stored shape is taken: the record already exists
  (ADR-0085 §4) and nothing new is stored.

## Non-goals

- **The statement-lag warning and pending caption** — #617's surfaces;
  sequenced before this change's integration scenario, not absorbed by it.
- **Automatic guarded reconciliation refresh** — #619.
- **Measuring real withdrawal fees and the allowance verdict** — #620.
- **Editing any accepted ADR record** — refused by the append-only rule in
  `docs/design/adr/README.md`; a later record supersedes by name.
