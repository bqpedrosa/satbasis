# ADR-0136: A statement-lag candidate carries its exchange-lot basis

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-28
- Issues: #788 (part of #779; spec #780)
- Reads: ADR-0033 (lots are read from the event log in one shared walk),
  ADR-0034 (the one money rule and the derived estimate),
  ADR-0043 (a recorded zero is a figure, not an absent amount),
  ADR-0046 (a derived value is not stored), ADR-0085 §§3–4 and §8 (the
  compared figure and the `sourceId`-keyed reconciliation record),
  ADR-0107 (display-currency valuation and acquisition-date FX),
  ADR-0109 Decision 1 and 5 (the virtual outflow and assume-and-label limits),
  ADR-0111 Decisions 1 and 4 (plural corrections and the applied-candidates
  pending mark), ADR-0112 (the unexplained exclusion keeps observed-figure
  accounting and the receipt-date estimate), ADR-0116 (the final-walk bound),
  ADR-0122 (the unexplained exclusion's acquisition anchor), ADR-0133 (the
  24-candidate cap and ledger-mismatch dormancy), ADR-0134 (the speculative,
  non-correcting unreconciled warning), `packages/core/src/accounting/walk.ts`,
  `packages/core/src/accounting/statement-lag.ts`,
  `packages/core/src/accounting/basis.ts`,
  `packages/core/src/accounting/composition.ts`,
  `packages/core/src/accounting/valuation.ts`,
  `docs/design/glossary.md`, `docs/design/field-lists/home.md`
- Supersedes: ADR-0034 §"The estimate is derived, never written"'s
  receipt-date-price-only valuation, and ADR-0107 Decision 5's
  never-FX-converted reading of an estimated basis, for the carried
  exchange-lot portions of explained statement-lag candidate lots only. Every
  other clause of those records stands; no accepted record is edited.

## Context

An applied explained statement-lag correction draws the exchange source's
oldest lots at the latest candidate receipt time, and the exchange lots it
draws carry a recorded or stored basis. The candidate wallet receipts were
valued only at the receipt-date market price, ignoring the basis the assumed
movement actually brought across: a candidate backed by exchange lots bought at
a known cost was estimated at the market price on the day the wallet received
it. The shared walk already drew those lots; it discarded the slices, so no
reader could value the receipt from the basis the correction assumes moved.

The correction, its candidates and the drawn exchange lots are all derived at
read. Nothing about the carried basis is stored, and the wallet receipt stays a
null-basis candidate with `unknown` provenance, re-decidable once the statement
pairs it.

## Decision

1. **The shared virtual outflow reports the slices it drew.** The walk's FIFO
   draw of a correction's exchange source at its applied instant reports each
   drawn slice with its acquisition event id, acquisition time, sats, basis and
   provenance, leaving `Lot` and `Lots` unchanged. Every reader still shares
   one walk.
2. **Drawn slices are allocated across the correction's candidates in
   acquisition order.** For each applied explained correction, the reported
   slices are distributed across its candidate wallet receipt lots in ascending
   `acquiredAt`, ties broken by `acquisitionEventId` in UTF-16 code-unit order,
   each candidate taking at most its remaining sats; drawn slices are consumed
   in FIFO draw order, and any drawn slice with a null basis or any
   unbacked/undrawn shortfall is a fallback contribution. The allocation is a
   read-time map keyed by candidate `acquisitionEventId`, independent of input
   order, and mutates no input.
3. **Carried basis is converted at the drawn lot's acquisition date.** A
   drawn slice with a non-null recorded or stored basis carries that basis, and
   when its currency differs from the display currency converts once at the
   drawn exchange lot's acquisition date under ADR-0107's acquisition-date FX
   rule (nearest usable published rate at or before that date, a supported
   direct or inverted pair, floor arithmetic). A basis already in the display
   currency needs no FX, and a supported-currency recorded zero carries as an
   estimated zero rather than falling back. Null-basis and unbacked sats fall
   back to the candidate's receipt-date market estimate.
4. **Each candidate combines its portions into one estimated figure.** A
   candidate's carried portions and receipt-date fallback combine into one
   `estimated` basis over its remaining sats. The candidate stays under
   estimated provenance and estimated coverage — never known — and keeps its
   statement-pending label. A missing usable acquisition-date rate or origin
   currency for any carried portion, or a missing usable receipt price for any
   fallback portion, resolves the entire affected candidate `unknown`; a fully
   carried candidate with no fallback portion needs no receipt price point.
   When a candidate's live open sats differ from the matched capacity, the
   carried and fallback portions scale to the live sats by the existing
   proportional floor arithmetic.
5. **Every basis-resolving reader uses the same carried allocation.**
   `composePortfolio` and `unrealisedGain` pass the shared carried map into
   `resolveEstimatedBasis`; `valueSeries` shares the same corrected walk and
   holdings figures. No reader allocates or values independently, and
   `realisedPnl` takes no correction and stays uncarried. Dormant,
   overlap-refused and other unapplied corrections carry nothing, unexplained
   exclusions keep their observed-figure accounting and receipt-date estimate,
   and plural disjoint corrections each carry their own source's drawn basis.
6. **Nothing is written.** The carried basis, the reported slices and the
   allocation exist only at read time: no ledger event, provenance, Dexie
   schema/version, backup member or stored shape changes, and a candidate event
   keeps `basisMinor: null` and `unknown` provenance.
7. **The copy and specification state the new valuation.** The
   `Portfolio.costBasisEstimatedDefinition` copy names the recorded basis of the
   exchange lots a statement-lag correction assumes moved the receipt beside the
   receipt-date fallback and the derived-at-read, never-written statement.
   `docs/design/glossary.md` and `docs/design/field-lists/home.md` state the
   carried exchange-lot basis, its acquisition-date FX, estimated coverage and
   unknown-on-missing-rate/price rule.

## What stands, by name

- ADR-0034's one money rule, floor `BigInt` arithmetic, head-price reference
  time, coverage populations and derived-never-written rule stand; only the
  receipt-date-price-only valuation gives way for the carried portions of
  explained statement-lag candidate lots.
- ADR-0107's display-currency valuation, acquisition-date FX conversion,
  acquisition-date rate lookup, append-only cache and `€0` FX impact on
  estimated lots stand; an estimated statement-lag candidate's carried portion
  converts once at its drawn exchange lot's acquisition date and still stays in
  estimated coverage with no FX impact on the gain split.
- ADR-0109's virtual outflow, candidate rule, allowance and assume-and-label
  limits stand; the wallet lot's basis stays `estimated` and no provenance is
  written.
- ADR-0111's plural corrections, source-agnostic keying, overlap refusal and
  applied-candidates-only `statementPendingSats` mark stand; an applied
  candidate resolving estimated keeps its statement-pending sats, and one
  resolving unknown contributes no estimated row or statement-pending sats.
- ADR-0112's unexplained exclusion, observed-figure accounting and
  receipt-date estimate stand, as do ADR-0116's final-walk bound and ADR-0122's
  acquisition anchor.
- ADR-0133's 24-candidate cap and ledger-mismatch-only dormancy stand, and
  ADR-0134's speculative unreconciled warning stays non-correcting and carries
  no basis.
- ADR-0043, ADR-0046 and ADR-0085 §§3–4 and §8 stand: a recorded zero is a
  figure, nothing derived is stored, and a check writes its record and nothing
  else.

## Rejected alternatives

- **Keep receipt-date price valuation for candidates** — the reform this
  record replaces: it ignores the basis the assumed movement carried and lets a
  candidate's estimate disagree with the exchange lots the correction draws.
  Refused because an explained statement-lag movement brought that lot's basis,
  not a fresh market purchase.
- **Persist the carried basis or rewrite candidate provenance** — refused by
  ADR-0033, ADR-0046 and ADR-0109 Decision 5: the correction is an assumption
  that goes dormant when the statement lands, so the candidate must stay
  re-decidable with its stored null basis and `unknown` provenance.
- **Promote a carried candidate to known coverage** — refused: the movement is
  assumed, not recorded by the statement, so the basis stays an estimate under
  estimated coverage and the statement-pending mark.
- **Allocate per reader** — refused in ADR-0033's terms: one shared walk and one
  basis resolver, so composition, value series and gain cannot disagree.

## Consequences

- **The core seam is held by**
  `packages/core/src/accounting/statement-lag.test.ts`'s "allocates drawn
  exchange-lot slices across candidates in acquisition and event-id order",
  "falls back to the receipt-date price for unbacked sats while carrying drawn
  basis", "falls back to the receipt-date price for sats drawn from a
  null-basis exchange lot", "carries a recorded zero exchange-lot basis as
  zero estimated basis", "converts carried foreign-currency slices at the
  drawn lot's acquisition date", "leaves carried candidates unknown when no
  acquisition-date rate exists", "leaves a candidate unknown when its fallback
  has no receipt price, and needs no price for a fully carried lot" and
  "scales a candidate to its live open sats and leaves realised P&L uncarried",
  beside `packages/core/src/accounting/basis.test.ts`'s carried-contribution
  cases.
- **The copy is held by**
  `apps/web/src/app/(app)/_components/portfolio-card.test.tsx`'s "opens the
  estimated definition by hover, tap and by keyboard focus", and the snapshot
  wiring by `apps/web/src/lib/portfolio-snapshot.test.ts`.
- **The specification is updated in** `docs/design/glossary.md` and
  `docs/design/field-lists/home.md`.
- **No store, version, backup member, route or contract schema changes.** The
  carried basis, draw slices and allocation are read-time only.
- **No accepted record is edited.** `git diff --stat` over
  `docs/design/adr/` names this record and its index row only.

## Non-goals

- Carrying basis for unexplained statement-lag exclusions (ADR-0112 keeps the
  observed-figure accounting and receipt-date estimate) — decided against.
- Carrying basis in realised P&L (ADR-0111 Decision 1 keeps `realisedPnl`
  correction-free and virtual outflows realise nothing) — decided against.
- Persisting a carried basis, provenance rewrite, new ledger event, Dexie
  schema/version or backup member — refused by ADR-0034, ADR-0046 and
  ADR-0109's never-written rule.
- Changing statement-lag matching, the 24-candidate cap, fee allowance,
  dormancy, overlap refusal, warning copy or any UI surface — those rules stand
  by name.
