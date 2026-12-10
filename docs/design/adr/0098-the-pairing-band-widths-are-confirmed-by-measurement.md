# ADR-0098: The pairing band widths are confirmed by measurement

- Status: Accepted
- Date: 2026-12-10
- Issues: #496
- Reads: ADR-0092 (the widths, what each decides and what each is sized
  against, and §Decision 5's filing of the measurement as #496), ADR-0090
  (the withhold band, its multiple and why the two bands differ), ADR-0093
  (the withhold band's receipt clause), ADR-0027 (`isCandidate`'s two
  comparisons, the parameters the caller passes with no core default),
  ADR-0050 (one transaction's fee is read once), `packages/core/src/chain-state/produce.ts`,
  `apps/web/src/lib/db/wallet-receipts.ts`, `CONTRIBUTING.md` §5.4 (nothing
  from the run leaves the device)
- Answers: ADR-0092 §Decision 5's hand-off — "The empirical question is
  therefore filed as #496, with its own acceptance criteria and its
  out-of-scope section, for whoever owns both the statements and the
  machine; this record implements none of it."
- Supersedes: ADR-0092 §Decision 5's classification clause,

  > **Chosen, not measured.** Both bands are chosen.

  only as a statement about the pair band's two widths and the tolerance's
  fee reading: those are now measured, on the #496 run below, and confirmed
  at their stated values. The withhold band's half of that clause stands —
  the run held no consolidation population to measure it against, so its
  width remains a chosen multiple (ADR-0092 §Decision 4, ADR-0090
  §Decision 3). Every other clause of ADR-0092 stands, as do the widths
  themselves: no constant moves, and no accepted record is edited.

## Context

ADR-0092 recorded the pair band (`windowMs = 86_400_000`, 24 h;
`toleranceSats = 10_000`) and the withhold band (`windowMs × 14` =
`1,209,600,000` ms, fourteen days) as chosen, not measured, because the
measurement needed a person's statements and wallet descriptor, which
`CONTRIBUTING.md` §5.4 keeps off the wire and out of the repository. It
filed the empirical question as #496 for whoever owns both the statements
and the machine.

#496 has now been run, on the maintainer's own machine, over their own
backup: 12 paired movements, and 9 imported statements spanning 269 days
(the paired movements span 238.57 days), so the run meets #496's
precondition from aggregates only. The run's harness decrypted the backup
locally and printed only counts, medians, 95th percentiles and maxima; the
aggregates it reported are the whole of the evidence this record cites, and
nothing from the run — no address, descriptor, key, txid, amount or
statement row — was committed, pasted, or sent anywhere.

## Decision

1. **The pair window stands, confirmed:** over the 12 movements the pass
   paired, `|outflow.occurredAt − receipt.occurredAt|` has count 12,
   median 44,400,500 ms, 95th percentile 50,098,400 ms and maximum
   51,106,000 ms, against the stated width of 86,400,000 ms: all 12 inside
   the band, 0 outside, and the maximum at 59% of the width (≈14.2 h of
   24 h). The median sits at about half the window, so the width is being
   used — settlement and statement-clock lag are real in this population —
   without the observed distribution pressing its edge. The population is
   the movements the pass paired, so it cannot by itself exhibit a movement
   the band missed outside the window; what it establishes is that the
   pairings the band makes in practice arrive well inside it, with headroom
   to spare, and nothing in the observed distribution argues for a narrower
   or a wider window.

2. **The tolerance stands, confirmed:** over the same 12 movements,
   `|movedSatsOf(outflow) − receipt.sats|` — the outflow's sats less the
   transaction's elected fee, read once (ADR-0050), against the receipt —
   is 0 at the median, the 95th percentile and the maximum: all 12 inside
   the 10,000-sat tolerance, at zero difference. Converted at the run's own
   fetched price (Coinbase BTC-USD spot fetched at run time, $48,184.545),
   10,000 sats is $4.82, buying 66.67 sat/vB on a 150 vB transaction, 40
   sat/vB on 250 vB and 20 sat/vB on 500 vB. ADR-0092's caveat stands in
   these terms: a fee spike above those rates is still a pair the tolerance
   will not make, and a person pairs it by hand. The measured zero
   differences say the fee reading, not the tolerance's headroom, is what
   closes the amount gap in practice; the width that absorbs a spike is
   unchanged.

3. **The withhold band stands, unmeasured by this run:** the run held no
   consolidation population — 0 transfer groups and 0 group outflows — so
   there is no consolidation-delay distribution to place against the
   1,209,600,000 ms withhold width: count 0, no median, percentile or
   maximum, neither inside nor outside. A width with no observation against
   it does not move in either direction, and this record claims no
   measurement for it. Its fourteen-day multiple remains what ADR-0090 and
   ADR-0092 §Decision 4 say it is — a chosen multiple of the pair band,
   wider than the band that pairs because a miss is final where a false
   pair is repairable — and the pair-window confirmation in §Decision 1
   leaves the multiple's base measured at its stated value.

## Consequences

- Both widths reach production unchanged from
  `apps/web/src/lib/db/wallet-receipts.ts:16-20`, and core still holds no
  default for either; the pair band's two comparisons remain
  `isCandidate` in `packages/core/src/chain-state/produce.ts`, held at
  exactly these widths by `produce.test.ts` and
  `produce-unpaired.test.ts` as ADR-0092's §Consequences name them. This
  record writes no code and moves no constant (ADR-0019, ADR-0046).
- The figures this record confirms against are stated in §Decision 1–3
  above, aggregates only: 12 paired movements over a 269-day statement
  span; time differences inside the window at a 59% maximum; amount
  differences of exactly 0 sats; a 10,000-sat tolerance worth $4.82 at
  $48,184.545 per BTC; and a consolidation count of 0. A reader who wants
  the run's own statement finds the same aggregates on #496; no data
  behind them exists in this repository, by design (§5.4).
- ADR-0092's "chosen, not measured" classification now reads, for the pair
  band, as superseded by clause above; its sizing arguments (§Decision 4)
  are the arguments this measurement was read against, and they stand.
- The withhold band's unmeasured status is a stated limit of this run, not
  a deferred work item with its own ticket: #496 asked for one run, the
  run found no consolidation to measure, and re-running #496 on a schedule
  is its stated out-of-scope. A future run that holds a grouped population
  would answer the withhold clause the same way, in its own record.
- No store, Dexie version, `docs/design/schema-versions.md` row, backup
  member, route, response shape or copy key is added, and no heuristic,
  candidate rule or withhold predicate moves (ADR-0027, ADR-0050,
  ADR-0053, ADR-0090, ADR-0093 all stand).
