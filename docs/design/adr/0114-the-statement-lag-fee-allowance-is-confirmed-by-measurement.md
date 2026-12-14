# ADR-0114: The statement-lag fee allowance is confirmed by measurement

- Status: Accepted
- Date: 2026-12-14
- Issues: #620
- Reads: ADR-0109 (the statement-lag decision, its Decision 3 fee
  allowance and its §Non-goals filing of the measurement as #620),
  ADR-0092 (a band stated as chosen, not measured, and the filing of
  its measurement as #496), ADR-0098 (the measurement record that
  confirmed the pair band's widths and the supersession-by-clause
  shape), ADR-0085 (the compared figure and the reconciliation
  record the allowance is read against),
  `packages/core/src/accounting/statement-lag.ts`,
  `CONTRIBUTING.md` §5.4 (nothing from the run leaves the device)
- Answers: ADR-0109 Decision 3's hand-off — "No measurement sizes it
  and none is claimed; the keep/raise/lower verdict belongs to #620,
  whose outcome this record does not state" — and ADR-0109
  §Non-goals' "**Measuring real withdrawal fees and the allowance
  verdict** — #620, open. The allowance above is chosen, not
  measured, and this record states no outcome for that measurement."
- Supersedes: ADR-0109 Decision 3's classification clause,

  > **The fee allowance is chosen, not measured.** A subset explains the
  > difference when its summed remaining sats fall within
  > `max(10_000 sats, 1% of the difference)` capped at 250_000 sats of the
  > difference — struck inclusively, with the percentage floored. The shape
  > is arithmetic, not a dataset: the floor binds below a 1,000,000 sats
  > difference, one percent binds above it, and the cap binds once one
  > percent would pass 250_000 sats. No measurement sizes it and none is
  > claimed; the keep/raise/lower verdict belongs to #620, whose outcome
  > this record does not state.

  and ADR-0109 §Non-goals' bullet naming #620 as open, quoted above,
  by clause only: the allowance is now measured, on the #620 run
  below, and confirmed at its stated values. Every other clause of
  ADR-0109 stands — the candidate rule, the dormancy guards, the
  ambiguous-case refusal, the assume-and-label limits and the
  remaining §Non-goals — as does the allowance itself: no constant
  moves, and no accepted record is edited. ADR-0109's own `Status:`
  line (Proposed, staged for a person's approval) is not edited by
  this record, by the append-only rule.

## Context

ADR-0109 recorded the statement-lag reading and stated its fee
allowance as chosen, not measured: a subset explains the
reconciliation difference when its summed remaining sats fall within
`max(10_000 sats, 1% of the difference)` capped at 250_000 sats,
struck inclusively with the percentage floored. It filed the
keep/raise/lower verdict as #620, because the measurement needed a
person's statements and wallet rows, which `CONTRIBUTING.md` §5.4
keeps off the wire and out of the repository.

#620 has now been run, on the maintainer's own machine, over their
own backup, locally on 2026-12-14. The run printed only aggregates;
those aggregates, posted on #620, are the whole of the evidence this
record cites, and nothing from the run — no address, descriptor,
key, txid, per-withdrawal amount or statement row — was committed,
pasted, or sent anywhere.

## Decision

1. **The allowance stands, confirmed — keep:** over the 12 paired
   statement-recorded withdrawals measured, `sent − received` is
   min 0, median 0, 95th percentile 0 and maximum 0 sats, and the
   fee share (`diff / sent`) is median 0.0000%, 95th percentile
   0.0000% and largest 0.0000%. All 12 are explained by the allowance
   `min(250_000, max(10_000, floor(1% of sent)))`, struck
   inclusively: 12/12 inside, 0 beyond the allowance, and 0 negative
   diffs. The recipient-side fee component is zero on every measured
   withdrawal — the allowance was never needed, let alone spent —
   so no measured figure argues for raising or lowering it, and the
   maintainer's verdict, decided on these numbers, is to keep the
   allowance at its stated values. No constant moves.
2. **The population is the paired movements only.** The run measured
   the 12 withdrawals the pairing pass paired. 21
   exchange-withdrawal movements had no paired receipt and are
   counted only, not measured; 3 wallet-only movements were
   excluded. A population drawn from pairings this record cannot
   exhibit a withdrawal the pairing missed, so the zero diffs
   establish what the paired population shows, and no more.
3. **The measurement is Strike-only; the reading is not.** ADR-0109
   Decision 5 states the core reading is source-agnostic, with
   Strike its first and only current instantiation, and this run
   measured that instantiation only. A fee-deducting source would
   need the cushion the allowance provides, which this run neither
   sizes nor rules out.
4. **The keep rationale is stated, not implied:** the population is
   small-n (12), and the allowance is also insurance against a fee
   policy change at the source, which would otherwise silently stop
   corrections. Keeping the stated values is the verdict those two
   reasons carry after a run in which the allowance was never
   spent.

## What stands, by name

- ADR-0109 Decisions 1, 2, 4 and 5 and Decision 3's allowance shape,
  inclusive strike, floor, cap and ambiguous-case refusal — only
  Decision 3's "chosen, not measured" classification and §Non-goals'
  #620-open bullet are superseded, by clause above. The choice of
  shape (floor, one percent, cap) is unchanged; what moves is its
  evidence status, from chosen to measured and confirmed.
- ADR-0092 and ADR-0098 — a band stated as chosen and later
  confirmed by measurement is the precedent this record follows:
  the widths stand at their stated values, the sizing arguments are
  the arguments the measurement was read against, and no accepted
  record is edited.
- ADR-0085 — the compared figure, the reconciliation record and
  "a check writes the record and nothing else" stand; this
  measurement read the maintainer's own statements and wallet rows
  off the device and wrote nothing to the log.

## Rejected alternatives

- **Lower the allowance to fit the observed zero** — the run's
  largest diff is 0 sats, so a zero allowance would explain this
  population exactly. Refused on the stated rationale: the
  population is 12 paired movements only (§Decision 2), the reading
  is source-agnostic while this measurement is Strike-only
  (§Decision 3), and a fee-deducting source or a changed fee policy
  would then silently stop corrections (§Decision 4).
- **Raise the allowance for headroom** — no measured diff approaches
  the allowance, let alone its floor, so widening it would be sized
  by nothing. Refused: a width with no observation pressing it does
  not move.
- **Treat the 21 unpaired movements as measured zeroes** — they had
  no paired receipt to measure a diff against, so they are a count
  only. Refused: an unmeasured movement is not a zero fee.

## Consequences

- **The unchanged allowance is held by**
  `packages/core/src/accounting/statement-lag.ts` — its
  `ALLOWANCE_FLOOR_SATS` (10_000) and `ALLOWANCE_CAP_SATS`
  (250_000) constants and the floored one percent struck against
  them — **and by its cases in**
  `packages/core/src/accounting/statement-lag.test.ts`, including
  "strikes the allowance inclusively and floors one percent",
  "allows the floor when the difference is small" and "refuses when
  the gap exceeds the allowance" as ADR-0109's §Consequences name
  them. This record writes no code and moves no constant.
- The figures this record confirms against are stated in §Decision
  1–4 above, aggregates only: 12 paired withdrawals with
  `sent − received` min/median/p95/max all 0 sats and fee share
  median/p95/largest all 0.0000%; 12/12 inside
  `min(250_000, max(10_000, floor(1% of sent)))` struck inclusively,
  0 beyond, 0 negative; 21 unpaired exchange withdrawals counted
  only and 3 wallet-only movements excluded. A reader who wants the
  run's own statement finds the same aggregates on #620; no data
  behind them exists in this repository, by design (§5.4).
- ADR-0109 Decision 3's "chosen, not measured" classification now
  reads, for the allowance, as measured and confirmed by this
  record, and its §Non-goals #620 bullet as answered; its shape,
  sizing sentences and every other clause stand.
- **No store, Dexie version, `.zksats` member, stored shape, route
  or copy key is added**, and no candidate rule, dormancy guard or
  correction predicate moves (ADR-0109, ADR-0111 and ADR-0112
  stand). No accepted record is edited.

## Non-goals

- **Re-measuring on a schedule or enlarging the population** — #620
  asked for one run over the maintainer's own data; re-running it
  periodically is not decided here. A future run over a wider
  population would answer the same question in its own record.
- **Changing any allowance constant or per-source override** — the
  verdict is keep, at the stated floor, percent and cap, for every
  source the source-agnostic reading serves.
- **Editing ADR-0109 or any accepted ADR record** — refused by the
  append-only rule in `docs/design/adr/README.md`; this record
  supersedes by clause instead, and ADR-0109's `Status:` line
  stands as written.
