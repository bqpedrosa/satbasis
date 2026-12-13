# ADR-0109: Statement lag is assumed and labelled

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-13
- Issues: #616 (part of #612)
- Reads: ADR-0002 (the statement is the ledger of record; the API is
  enrichment), ADR-0033 (lots are read from the event log, FIFO, nothing
  persisted), ADR-0034 §"The estimate is derived, never written", ADR-0085
  §§3–4 and §8 (the compared figure, the `sourceId`-keyed record carrying
  `checkedAt` and `ledgerSats`, and a check writes the record and nothing
  else), ADR-0092 (a band stated as chosen, not measured),
  `packages/core/src/accounting/statement-lag.ts`,
  `packages/core/src/accounting/statement-lag.test.ts`,
  `packages/core/src/accounting/index.ts`, `docs/design/glossary.md`
  §Basis and confidence
- Answers/adds to: ADR-0002's Decision — "the monthly account-statement CSV
  is the complete ledger", parsed statement events are "authoritative over
  anything the API could say about them"; ADR-0033's rule that a lot is "a
  value computed on every read, not a stored record", with every consumer of
  sats drawing through the same helper; ADR-0034 §"The estimate is derived,
  never written" — "The estimate is a value and never an event… no
  provenance is persisted"; ADR-0085 §3's compared figure and reported
  difference, §4's record fields (`sourceId`, `checkedAt`, `ledgerSats`),
  and §8's "A check writes the record and nothing else". Nothing here
  supersedes any clause of those four records: each stands, and no accepted
  record is edited.

## Context

The statement of record arrives monthly, and a movement can land in a wallet
before the statement that records the sending side arrives. In that interim
the log still shows the sats at the sending source while the receiving
wallet shows them again as a lot with no known basis: holdings double-count,
per-source figures are wrong, and the wallet lot's estimated basis carries
no reason. ADR-0085's reconciliation already proves the exchange-side
figure from the browser, but until #614/#615 nothing connected that
difference to the portfolio reading.

#614 built the pure matching reading in core and #615 applied it as a
virtual outflow in the shared portfolio walk, with dormancy guards. This
record states that decision as built; it builds nothing further, and the
warning, dual figures, automatic refresh and fee measurement that follow
belong to open siblings named in §Non-goals.

## Decision

1. **Exactly one explaining subset is applied, once, in the shared walk.**
   When exactly one subset of candidate wallet receipts explains the
   reconciliation difference (Decision 2, within the allowance of
   Decision 3), that explained amount is applied as a virtual FIFO outflow
   of the exchange source inside the shared lot walk — at the latest
   candidate receipt's time, drawing the oldest exchange lots first, as the
   stored Send will when the statement arrives — so the headline, the
   gain and coverage, and the breakdown all read the same corrected lots.
   The virtual outflow is never persisted: it writes no ledger event, no
   deposit and no provenance, fires no `pendingOutflow` warning, and
   realises nothing. With no matching input, every reading is exactly
   today's figure.
2. **The candidate rule.** Candidates are lots with no known basis (`basisMinor`
   is null — provenance alone does not settle it) from a wallet source,
   received after the exchange source's latest statement period end and on
   or before the check, contributing their remaining sats. A subset that
   overshoots the difference explains nothing, the empty subset never
   explains a positive difference, a non-positive difference explains
   nothing, and with no statement period end there is nothing to explain.
3. **The fee allowance is chosen, not measured.** A subset explains the
   difference when its summed remaining sats fall within
   `max(10_000 sats, 1% of the difference)` capped at 250_000 sats of the
   difference — struck inclusively, with the percentage floored. The shape
   is arithmetic, not a dataset: the floor binds below a 1,000,000 sats
   difference, one percent binds above it, and the cap binds once one
   percent would pass 250_000 sats. No measurement sizes it and none is
   claimed; the keep/raise/lower verdict belongs to #620, whose outcome
   this record does not state. Two different subsets both explaining the
   difference refuse, and a gap beyond the allowance refuses: ambiguous
   cases apply nothing.
4. **Dormancy guards.** A correction applies nothing when a statement
   landed after the check it rests on, or when the record's stored ledger
   figure (`ledgerSats`, ADR-0085 §4) no longer matches the log's current
   figure for that source. Every reading then stays at today's figure, and
   a dormant correction reads exactly as no correction — because the
   imported statement's own pairing then owns the movement. The outflow
   draws only from the exchange source the correction names.
5. **Assume-and-label, with its limits.** The explained difference is
   assumed to be the statement-lagged movement and labelled as such —
   statement-pending, with the check date the label belongs to. The derived
   book stays canonical: no observed-summed total is introduced, and no
   figure is summed from the exchange's observed balance. The wallet lot's
   basis stays `estimated`: no API figure promotes a basis to known, and no
   provenance is written. The core reading is source-agnostic; Strike is
   its first, and only current, instantiation. The user-facing warning and
   Home labelling of this assumption are not built here (§Non-goals).

## What stands, by name

- ADR-0002 — the statement is the ledger of record and parsed statement
  events are authoritative; the virtual outflow writes no event and goes
  dormant once the statement lands, so the statement's own pairing owns
  the movement and the reconciliation figure stays enrichment.
- ADR-0033 — lots are read from the event log and computed on every read,
  nothing persisted, every consumer drawing through the same helper; the
  virtual outflow is a non-event draw inside that walk, and it draws the
  oldest exchange lots first exactly as the stored Send will.
- ADR-0034 — the estimate is derived, never written: the correction is a
  read-time value, the wallet lot's basis stays `estimated`, no provenance
  is promoted or written, and the receipt stays re-decidable.
- ADR-0085 — the compared figure and its reported difference (§3), the
  `sourceId`-keyed record carrying `checkedAt` and `ledgerSats` (§4), and
  "a check writes the record and nothing else" (§8) all stand; this reading
  consumes that record and writes nothing.

## Rejected alternatives

- **Per-reading adjustment** — correcting each figure where it renders would
  leave headline, gain/coverage and breakdown disagreeing with one another.
  Refused in ADR-0033's terms: one shared walk, so every reading draws the
  same corrected lots.
- **Provisional writer** — writing an interim transfer or outflow so the log
  itself balanced would assert a movement no statement has recorded.
  Refused in ADR-0033's and ADR-0034's terms: nothing persisted, no invented
  event, the estimate derived at read and never written.
- **Ask-first (manual) claim** — letting a person claim the lagged movement
  on an interim guess. Refused as #612 states it: ambiguous cases wait for
  the statement. Where more than one subset explains the difference, or the
  gap exceeds the allowance, nothing is applied and no claim is offered.

## Consequences

- **The matching reading is held by its cases in**
  `packages/core/src/accounting/statement-lag.test.ts`: "explains the
  difference when one candidate subset lands within the fee allowance",
  "refuses when two different subsets both explain the difference", "refuses
  when the gap exceeds the allowance", "allows the floor when the difference
  is small", "strikes the allowance inclusively and floors one percent",
  "excludes receipts before the statement period end, after the check, with
  known basis, or from a non-wallet source", "admits a lot received exactly
  at the check instant", "contributes a partially consumed lot at its
  remaining sats", "refuses an overshooting subset while admitting an
  explaining one", "returns none for a non-positive difference and never for
  the empty subset", and "returns none when there is no statement period
  end" — over `matchStatementLag` in
  `packages/core/src/accounting/statement-lag.ts`, exported through
  `packages/core/src/accounting/index.ts`.
- **The walk integration and dormancy are held by the same file's portfolio
  cases**: "headline, gain coverage and breakdown all read the corrected
  Strike lots", "consumes the oldest Strike lots first, as the stored Send
  will", "applies the virtual outflow at the latest candidate receipt time
  and not before", "draws only from the exchange source named by the
  correction", "fires no pending-outflow warning, persists nothing and
  realises nothing", "reads today's figures with no matching input", and
  "treats a dormant correction exactly as no correction", with its two
  guards in "applies nothing when a statement landed after the check" and
  "applies nothing when the stored ledger figure no longer matches the log".
- **The term is defined for the reader** in
  `docs/design/glossary.md` §Basis and confidence, which names the interim
  state and states that the reading assumes and labels it without promoting
  the estimated basis.
- **No accepted record is edited.** `git diff --stat` over
  `docs/design/adr/` names this record and its index row only; ADR-0002,
  ADR-0033, ADR-0034 and ADR-0085 stand as written.
- **No store, version or product surface changes.** No Dexie version, no
  `.zksats` member, no stored shape and no product surface is taken or
  described as changed; this record writes no code.

## Non-goals

- **The statement-lag warning producer and its Home rendering** — #617,
  open. This record states the assume-and-label reading; it does not build
  or claim the warning or the label's surface.
- **Derived-beside-observed breakdown rows (dual figures)** — #618, open.
  The derived book stays canonical here; no dual figure is decided.
- **Automatic guarded reconciliation refresh** — #619, open. A check still
  writes its record as ADR-0085 states; nothing here refreshes it.
- **Measuring real withdrawal fees and the allowance verdict** — #620,
  open. The allowance above is chosen, not measured, and this record states
  no outcome for that measurement.
- **Editing any accepted ADR record** — refused by the append-only rule in
  `docs/design/adr/README.md`; a later record supersedes by name.
