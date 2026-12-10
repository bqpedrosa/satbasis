# ADR-0099: The outflow a stored estimated basis holds is its own warning

- Status: Accepted
- Date: 2026-12-10
- Issues: #497
- Reads: ADR-0093 (§Decision 1 and §Decision 2, §"The state a person sees",
  §Non-goals and §Consequences' "The missing report is #497"), ADR-0097 (§3 and
  §Non-goals), ADR-0044 (§Decision's producer boundary and per-source row
  shape), ADR-0041 (§"One walk member", §Decision's `pendingOutflow` population
  and §Consequences' "a kind without a producer cannot stay declared"),
  ADR-0091 (`disposed`), ADR-0089 (`dismissed`), ADR-0037 (group members),
  ADR-0019, ADR-0020 and ADR-0046 (nothing derived is stored), ADR-0077,
  ADR-0052 and ADR-0084 (the per-source warning rows),
  `packages/core/src/contract/index.ts`,
  `packages/core/src/chain-state/produce.ts`,
  `packages/core/src/accounting/composition.ts`,
  `packages/core/src/accounting/walk.ts`,
  `apps/web/src/lib/portfolio-snapshot.ts`,
  `apps/web/src/app/(app)/_components/portfolio-warnings.tsx`,
  `apps/web/messages/en.json` and `docs/design/field-lists/home.md`
- Answers: ADR-0093 §Non-goals' "the report's surface" and §Consequences' "The
  missing report is #497", restated by ADR-0097 §Non-goals' "A cause-level
  report for an outflow an asserted receipt holds `pending` … ADR-0093 files
  that as #497."
- Supersedes: none. ADR-0093, ADR-0097, ADR-0044 and ADR-0041 are quoted and
  left as written.

## Context

ADR-0093 decides that a stored `basisProvenance: "estimated"` is not
re-decidable, and §"The state a person sees" records the surface that was left
to this ticket: the outflow the pair would have made stays `pending`, and the
only row that names it is the anonymous `pendingOutflow` warning, whose copy
"names no cause" and whose target is `/activity`. Nothing says why the transfer
will not pair, and no screen offers the person an explanation of the state they
are in. ADR-0093 files the missing report as #497.

ADR-0097 moves the boundary this report is written against. It adds
`holdsAssertedReceipt` to `produceUnpairedOutflowDecisions`
(`packages/core/src/chain-state/produce.ts`), so the pass skips its write while
the asserted receipt's own confirmed output is still stored and structurally
candidate — not spent by the outflow's own transaction and not the outflow's own
net-shape change output — past the pair band and outside the tolerance. The
outflow therefore does not become `unpaired` when the pair window lapses; it
stays `pending` until the receipt or its output is gone, which makes the report
durable rather than different. This record reads ADR-0097 and does not repeat
the earlier sentence that the band's lapse ends the state.

The state is reachable only through a restore. No production writer emits
`basisProvenance: "estimated"` (ADR-0093 §Decision 3), the schema accepts the
value (`BASIS_PROVENANCES` in `packages/core/src/contract/index.ts`) and a
restored `.zksats` (ADR-0020) can carry one into the log, so the report describes
a state a backup produces and the tree must not pretend it cannot.

## Decision

1. **The report is a warning kind of its own:
   `estimatedBasisOutflow`.** It joins `PORTFOLIO_WARNING_KINDS` in
   `packages/core/src/contract/index.ts` and renders under
   `Portfolio.warnings.estimatedBasisOutflow`, beside the `pendingOutflow` row it
   explains. A second row or a second copy variant of `pendingOutflow` is not
   taken: ADR-0041 makes that kind one aggregated row with a null `sourceId` and
   `label`, whose copy names the relation only, and the state this row reports is
   per source — the receipt and the outflow sit under one `sourceId` — so folding
   it into the aggregate would either attribute a cause to every pending outflow
   in the log or hide which account is stranded. An Activity-only explanation is
   not taken either: the person reading Home's warnings is the one who needs the
   cause, ADR-0093 §"The state a person sees" keeps the two panels offering no
   repair, and a panel would have to match the specific outflow to the receipt,
   a decision #497 declined when it chose same-source co-occurrence.

2. **The row appears once per qualifying source.** The producer renders one row
   for an `active` `wallet` source whose stored events hold both a
   `selfTransferOut` with `pairingStatus: "pending"` and a receipt
   `isAssertedReceipt` names — an `unknownBasisAcquisition` whose
   `basisProvenance` is `"estimated"` (`packages/core/src/chain-state/produce.ts`,
   the predicate ADR-0097's withhold reads) — under that same `sourceId`. The
   predicate is exported from `@zk-sats/core` for this reader rather than spelled
   again, so the report's cause and the pass's guard cannot drift apart. The
   row's `id` is `estimatedBasisOutflow-${source.id}`, its `sourceId` the
   source's `id`, its `label` its current `Source.label`, and its `sats` null.

3. **The trigger and the figure are two populations.** The row is produced only
   while a `pending` outflow is at the source, but its `count` is that source's
   whole slice of the lot walk's pending population — every id in
   `pendingOutflowEventIds` (`packages/core/src/accounting/walk.ts`) whose event
   carries the source's `sourceId`. That is `pendingOutflow`'s population, so a
   `dismissed` outflow at the same source is counted (ADR-0089), a `paired` one
   whose counterpart is missing is counted, and a group member, an `unpaired` and
   a `disposed` outflow are not (ADR-0037, ADR-0091). The figure is the walk's
   own reading, not a second derivation: `composePortfolio` publishes
   `pendingOutflowEventIds` on `PortfolioComposition` beside the `warnings` array
   it already reduces to a length, and `apps/web` counts that list's slice rather
   than walking the log again, which is ADR-0041 §"One walk member"'s rule. A
   `pending` outflow is never a group member — `membersOf` only accepts a member
   whose `pairingStatus` is `paired` — so the two readings agree on every log and
   the row can never be produced with a figure of zero.

4. **The absent conditions are the source's, not the pair's.** The row is absent
   when the stored estimated receipt carries a different `sourceId`, when the
   source holds no such receipt, when its only estimated event is not an
   `unknownBasisAcquisition`, when the source's `status` is not `active`, when its
   `kind` is not `wallet`, and when it holds no `pending` outflow — a `dismissed`,
   `unpaired` or `disposed` outflow alone does not trigger it. The report
   therefore fires on same-source co-occurrence and matches no outflow to the
   receipt candidate by candidate; the copy is bounded by what co-occurrence
   keeps true.

5. **The copy names the stored estimated basis as the reason and offers the
   declaration without urging it.** `Portfolio.warnings.estimatedBasisOutflow` is
   one ICU plural over `{count}` with `{label}`: it says the transfers cannot be
   paired while an estimated basis is stored and that the person can record them
   as disposed in Activity. It names no withhold band, no pair window, no
   completed search and not that the receipt's own output is still stored, because
   co-occurrence keeps none of those true (ADR-0090, ADR-0092, ADR-0097 §4). The
   declaration is ADR-0091's `declareLedgerDisposal`, whose `disposed` value the
   walk consumes as a disposal and the realisation records with no proceeds and
   no gain; ADR-0093 §"The state a person sees" names it and does not recommend
   it, and neither does this copy — whether the sats left the person's control is
   theirs to say. The warning's target is `/activity`, the screen that carries
   the declaration.

6. **The producer is web-side, in `derivePortfolioSnapshot`.** The row is built
   beside `sourceFailureWarnings` and `walletUnlinkedOutputWarnings` in
   `apps/web/src/lib/portfolio-snapshot.ts`, which is where ADR-0044 §Decision
   puts a per-source warning and where ADR-0041 §Consequences expects every
   declared kind to have one. `packages/core`'s composition stays lot-only: it
   publishes the population it already holds and produces no warning of its own,
   so ADR-0044's boundary and ADR-0041's two aggregated kinds stand as written,
   and no accepted record is superseded. The target joins
   `WARNING_TARGETS`'s exhaustive `Record<PortfolioWarningKind, string>` in
   `apps/web/src/app/(app)/_components/portfolio-warnings.tsx`, so a kind with no
   target is a `pnpm typecheck` failure rather than a review finding.

7. **Nothing is stored.** The row is derived on read from the stored log and the
   stored sources; no Dexie version, `.zksats` member, format version, store,
   `PAIRING_STATUSES` value or `PortfolioWarning` field moves, and
   `isReDecidableReceipt` and every pass that reads it are untouched (ADR-0019,
   ADR-0020, ADR-0046, ADR-0093).

## Why it is not a second `pendingOutflow`

The two rows read the same population for their figure, which is why the
distinction is worth stating. `pendingOutflow` answers "how many outgoing
transfers are still counted as mine", is one aggregate over the whole log, and
must stay that: it is the row ADR-0041 decides, Home renders it with a null
`sourceId`, and its copy names no cause. This row answers "which account is
stuck, and why": its trigger is a second fact at the same source, its figure is
that source's slice of the first row's population, and its copy names the
estimated basis and the declaration. Folding the second fact into the first would
either make every pending outflow look stranded or make the strand invisible
whenever the account also holds ordinary pending outflows, and a copy variant
keyed on a hidden fact has nowhere in the warning's shape to carry that fact
without inventing a field (ADR-0046).

## Consequences

- **The producer's cases.** `apps/web/src/lib/portfolio-snapshot.test.ts` holds
  "warns for an active wallet source whose pending outflow a stored estimated
  receipt strands" (one row per source, never one per outflow),
  "keeps the estimated-basis warning off a source that does not hold both facts"
  and "counts the source's whole pending-outflow slice in the estimated-basis
  row". `pnpm --filter @zk-sats/web exec vitest run
  src/lib/portfolio-snapshot.test.ts --coverage.enabled=false` runs them from a
  fresh checkout.
- **The population.** `packages/core/src/accounting/composition.test.ts`'s
  "counts the pending outflows the walk sums and no others" asserts the
  `pendingOutflowEventIds` `composePortfolio` now publishes, and that the group
  member, the `unpaired` and the `disposed` outflow are not among them.
- **The exhaustive producer case.**
  `apps/web/src/app/(app)/_lib/portfolio-warning-producers.test.tsx`'s "produces
  every warning kind the contract declares" filters `PORTFOLIO_WARNING_KINDS`
  against the kinds `derivePortfolioSnapshot` produces from the stored events a
  restore leaves, with an estimated-receipt fixture beside its `pendingOutflow`
  one, so a declared kind with no producer stays a failing case
  (ADR-0041 §Consequences).
- **The copy and the target.**
  `apps/web/src/app/(app)/_components/portfolio-warnings.test.tsx`'s "links
  $kind to the screen that resolves it" holds the kind's accessible name and its
  `/activity` `href`, and its "renders exactly one link per warning" holds the
  one-link rule; `apps/web/messages/en.json` carries the plural, and the
  component writes no string of its own (§7.5).
- **The declaration the change relies on.** The `disposed` value the copy
  offers is ADR-0091's and lives in
  `packages/core/src/ledger/`; this change reads it and builds no panel, no
  write path and no new `pairingStatus`.
- **Nothing stored.** No Dexie version, `.zksats` member, format version, store,
  `PAIRING_STATUSES` value or route moves; the schema in
  `packages/core/src/contract/index.ts` gains only the warning kind
  (ADR-0019, ADR-0020, ADR-0046).
- **The specification.** `docs/design/field-lists/home.md`'s Portfolio warnings
  table gains the row with its population, its figure, the two-population
  distinction, its absent conditions, its copy rule and its `/activity` target;
  its placement column names `derivePortfolioSnapshot` over the walk's published
  population.
- **No browser case is owed.** The change adds no screen, route or navigation:
  the kind's copy and target are proven by the existing React Testing Library
  case, and the producers test proves the population, so no Playwright spec is
  added (ADR-0076's gates are untouched).
- **No accepted record is edited.** This record answers ADR-0093 and ADR-0097's
  hand-offs; it supersedes no clause of either, and ADR-0044's producer boundary
  and ADR-0041's two aggregated kinds stand as written.
