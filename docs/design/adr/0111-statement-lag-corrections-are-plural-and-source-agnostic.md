# ADR-0111: Statement-lag corrections are plural and source-agnostic

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-13
- Issues: #617 (part of #612)
- Reads: ADR-0109 (the statement-lag decision this record supersedes in one
  clause), ADR-0085 §§3–4 and §8 (the compared figure and the
  `sourceId`-keyed reconciliation record), ADR-0033 (lots read from the
  event log), ADR-0034 §"The estimate is derived, never written",
  `packages/core/src/accounting/statement-lag.ts`,
  `packages/core/src/accounting/statement-lag.test.ts`
- Answers/adds to: ADR-0109 Decision 1 — "Exactly one explaining subset is
  applied, once, in the shared walk" — and Decision 5's closing sentence,
  "Strike is its first, and only current, instantiation". This record
  supersedes those two clauses for the plural case and leaves every other
  clause of ADR-0109 standing: the candidate rule (Decision 2), the chosen
  fee allowance and ambiguous-case refusal inside one source (Decision 3),
  the dormancy guards (Decision 4), and the assume-and-label limits
  (Decision 5: nothing persisted, no observed-summed total, the wallet
  lot's basis stays `estimated`). No accepted record is edited.

## Context

ADR-0109 was written when the only exchange source that could hold a
reconciliation record was Strike, so its Decision 1 stated the walk's input
as a single correction. #617 wires the warning producer and Home rendering
and was asked whether two exchange accounts would each correct — and the
person deciding it reframed the question: not two Strike accounts, but the
open possibility of future integrations of the same kind (Coinbase, other
exchanges) reusing the plumbing. A singular input would have to be broken
again for the second exchange kind, and a Strike-keyed branch would have to
be found and removed. The matching reading itself (`matchStatementLag`)
was already per-source and source-agnostic; only the walk input, the
applied flag and the `EstimatedBasisBySource` mark were singular.

## Decision

1. **Zero or more corrections apply, one per exchange source.** The three
   core readings that take a correction — `valueSeries`, `unrealisedGain`
   and `composePortfolio` through `PortfolioInputs` — accept a list of
   `StatementLagCorrection`s. Each explained, non-dormant correction
   applies its virtual outflow once, at its own latest candidate receipt
   time, drawing the oldest lots of its named source first, exactly as
   ADR-0109 Decision 1 stated it for one correction. Omitting the list, or
   passing an empty one, reads exactly today's figures. `realisedPnl`
   still takes no correction and realises nothing from a virtual outflow.
2. **Overlap guard.** Candidate identity is `acquisitionEventId`. When two
   explained subsets — from any two exchange sources — share a candidate
   lot, neither overlapping correction applies: no virtual outflow is
   produced for either, the lot is never subtracted twice, and each such
   source warns as unexplained (#617's `statementLag` warning with
   `sats: null`). Disjoint explained subsets from different sources both
   apply. This is ADR-0109 Decision 3's ambiguous-cases refusal stated
   across sources; inside one source a second explaining subset still
   refuses the match outright.
3. **Source-kind-agnostic consumption.** The plural resolver, the walk,
   the warning producer and the statement-pending mark are keyed by
   `sourceId` and the reconciliation record's fields (`checkedAt`,
   `ledgerSats`, the compared figure's stacks, the source's statement
   periods and landing instants), never by a hardcoded source or by
   `kind === "strike"`. A `coinbase`-kind (or other exchange-kind) source
   holding a record of the ADR-0085 shape and statement records flows
   through the identical path with no core change. Building a producer for
   any new exchange kind is a separate ticket of its own; this record
   keeps the possibility open and builds none of it.
4. **The pending mark names applied candidates only.**
   `EstimatedBasisBySource.statementPendingSats` sums, per lot-source
   group, the remaining sats of lots that resolve to `estimated` and are
   candidates of an applied correction, identified by
   `acquisitionEventId`. Lots of a refused (overlap) or unexplained match
   contribute `0`, and a candidate with no usable price point resolves
   `unknown` and never enters an estimated row. `sats` and `basisMinor`
   are unchanged by the mark, and the wallet lot's basis stays
   `estimated` (ADR-0109 Decision 5).

## What stands, by name

- ADR-0109 Decisions 2–5 — the candidate rule (wallet-source lots with
  `basisMinor: null`, received after the period end and on or before the
  check), the chosen allowance (`max(10_000 sats, 1% of the difference)`
  capped at 250_000 sats, struck inclusively, floored), the dormancy
  guards (a statement landed after the check, or `ledgerSats` no longer
  matching the log, applies nothing and reads exactly as no correction),
  and the assume-and-label limits — all stand unchanged.
- ADR-0002, ADR-0033, ADR-0034 and ADR-0085 as ADR-0109 named them: the
  statement is the ledger of record, lots are computed on every read and
  never persisted, the estimate is derived and never written, and a check
  writes its record and nothing else. The plural walk writes no event,
  deposit or provenance and realises nothing, per correction exactly as
  ADR-0109 held it for one.

## Rejected alternatives

- **One correction at a time, chosen by priority** — applying whichever
  source's subset was considered first and refusing the rest would make
  the corrected figures depend on iteration order and would silently drop
  a named difference the snapshot can explain. Refused: disjoint subsets
  both apply; only a shared candidate refuses, and it refuses both.
- **Subtract a shared candidate once and split the difference** — one
  wallet lot cannot be the lagged movement of two exchange accounts, and
  apportioning its sats between them would assert a movement neither
  statement records. Refused in ADR-0109's ambiguous-cases terms.
- **Key the plumbing on Strike today, generalise when a second exchange
  lands** — the generic shape costs nothing extra today (the resolver is
  already per-source), and a Strike branch would be the thing a future
  Coinbase producer must first remove. Refused by the person's 617.1
  answer, which asks for the open possibility.

## Consequences

- **The plural behaviour is held by its cases in**
  `packages/core/src/accounting/statement-lag.test.ts`: "two disjoint
  explained corrections both apply and overlapping corrections apply
  neither" — driven through `composePortfolio` with a `coinbase`-kind
  second source, holding the strike and coinbase rows corrected, the
  wallet estimated row's `statementPendingSats` at the applied candidates'
  sats when disjoint and at `0` when overlapping, and an empty correction
  list reading exactly today's holdings. The singular cases ADR-0109
  lists keep passing with the one-element list.
- **The web producer and Home surface are held by #617's cases**:
  `portfolio-snapshot.test.ts`'s statement-lag warning cases (explained,
  unexplained, silent and dormant branches, and a coinbase-kind source
  through the same path), `portfolio-warnings.test.tsx`'s two copy
  variants naming the check date, and `portfolio-card.test.tsx`'s
  statement-pending caption case.
- **No accepted record is edited.** `git diff --stat` over
  `docs/design/adr/` names this record and its index row only; ADR-0109
  stands as written, superseded in the two clauses above by name.
- **No store, version or persisted shape changes.** No new Dexie version,
  no `.zksats` member, and no observed-summed total beside the derived
  book.

## Non-goals

- **Building a reconciliation producer for Coinbase or any other
  exchange** — the open possibility is kept open, not built. A future
  producer writes a record in the ADR-0085 shape under its own ticket.
- **Producing a new reconciliation record for any exchange** — automatic
  guarded refresh is #619 and measuring the allowance is #620
  (ADR-0109 §Non-goals, standing).
- **Dual figures (derived beside observed)** — landed as ADR-0110 under
  #618 (closed): a breakdown row shows the observed figure beside the
  derived. This change adds no observed-summed total; ADR-0109 Decision 5
  stands.
- **Editing ADR-0109 or any accepted ADR record** — refused by the
  append-only rule in `docs/design/adr/README.md`; this record supersedes
  by name instead.
