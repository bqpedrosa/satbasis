# ADR-0102: Basis-less lots are attributed to their source

- Status: Accepted
- Date: 2026-12-10
- Issues: #571
- Supersedes: ADR-0041 rule 1's basis-first precedence
  (`docs/design/adr/0041-the-breakdown-has-two-unknown-buckets.md:60-62`,
  "Every open lot with `basisMinor === null`, whatever its source,
  contributes its `satsRemaining` to the single `unknownBasis` row") as it
  applies to a lot whose `sourceId` names a stored source, and rule 2's
  recorded-basis qualifier and closing sentence (`:67-72`, "A lot with a
  non-null `basisMinor` whose `sourceId` names a stored source contributes
  to that source's row" and "A source whose only open sats have no recorded
  basis gets no row"), and the row-order clause (`:89-92`) as scoped to the
  residual `unknownBasis` row. Rule 1's population sentence (the recorded
  basis, not estimability), rule 3, the aggregated warning population, the
  head-rate valuation and per-row floors, the rows-sum invariant, row
  identity and the no-price rule stand by name, and no accepted record is
  edited.
- Reads: ADR-0041 (`:60-92`, `:99-103` and §"One walk member"),
  ADR-0034 (the head price point and `coverage.unknownSats`),
  ADR-0043 (a recorded zero is not an absent amount),
  ADR-0046 (a count the view can derive is not stored),
  `docs/design/field-lists/home.md` §Portfolio breakdown

## Context

ADR-0041 put basis before source: every basis-less lot, whatever its source,
went to the single `unknownBasis` row, and a source whose only open sats had
no recorded basis got no row. On a real log that hid the source of a large
share of the holdings (#571: 21,947,753 of 53,805,545 sats in "Unknown
basis", and no row for a wallet source holding only basis-less lots) in a
breakdown whose title promises attribution by source. The maintainer
decided on 2026-12-10 that a source row shows its total open sats with the
basis-less portion called out in the row, that sourceless basis-less lots
keep one residual row, and that the aggregated warning stands (Q1/Q2/Q3=A).

## Decision

1. **A stored source is resolved before basis.** In `bucketLots`
   (`packages/core/src/accounting/composition.ts`) a lot whose `sourceId`
   names a stored source contributes to that source's row whatever its
   basis class: `kind` and `label` from the stored `Source` (the store wins
   over the lot's remembered `sourceLabel`, as ADR-0041 rule 2 already
   held), and `sats` the source's total open sats. A source holding only
   basis-less lots therefore gets its row, in its normal `sourceId` order.
2. **The portion is two required contract fields.** `PortfolioSourceBreakdown`
   gains `unknownBasisSats` and `unknownBasisValueMinor`, both integers
   beside `sats`/`valueMinor` in `portfolioSourceBreakdownSchema`
   (`packages/core/src/contract/index.ts`). For a source row the portion is
   the summed `satsRemaining` of that source's lots with
   `basisMinor === null`, and its value is that portion at the same head
   rate and floor (`valueMinorOf` in `composition.ts`'s `row()`) — never a
   second price and never row-value-minus-known-value. Membership is
   `basisMinor === null` exactly: an estimated provenance with a non-null
   basis (ADR-0041 rule 1's population sentence, standing) and a recorded
   `basisMinor: 0` (ADR-0043) are basis-known, and a basis-less lot stays in
   the portion even when a usable price point exists at its `acquiredAt`,
   so the portion is not `coverage.unknownSats` (ADR-0034). On an
   `unknownSource` row the portion is `0`; on the residual row it equals
   `sats`. `0 ≤ unknownBasisSats ≤ sats` on every row.
3. **Only sourceless lots branch on basis.** A basis-less lot whose
   `sourceId` is null or names no stored source joins the single residual
   `unknownBasis` row (`sourceId`/`label` null, even when the lot remembers
   a stale `sourceLabel`), emitted only when that residual accumulator holds
   lots. Basis-known sourceless lots keep ADR-0041 rule 3 exactly: the null
   group and one row per stale id labelled by the remembered `sourceLabel`
   of the lot with the greatest `acquiredAt` (ties to the earliest lot in
   the total order). `PORTFOLIO_BUCKET_KINDS` is unchanged.
4. **The warning, the invariant and the identity stand.** The aggregated
   `unknownBasis` warning still counts every open basis-less lot, sourced
   and sourceless alike, with `id`/`sourceId`/`label` null, `sats: null`,
   absent at zero and target `/activity`. `Σ breakdown[].sats` still equals
   `holdingsSats` — the portion is a sub-field of its row, never an additive
   row — row identity stays `kind` + `sourceId`, each row's `valueMinor`
   stays its total sats at the head rate by ADR-0034's floor rule, and with
   no usable price point the breakdown is still empty while the warnings
   are still produced. The rendered row calls the portion out under its
   total through `Portfolio.breakdownUnknownBasisPortion`, except on the
   residual row whose label already names the state.
5. **Nothing is stored.** The portion is derived at read time in
   `composePortfolio` alongside the rows it splits: no Dexie schema version,
   no `.zksats` member, no persisted breakdown (ADR-0046).

## Consequences

- **Evidence a fresh checkout carries.**
  `packages/core/src/accounting/composition.ts` (`bucketLots` resolving the
  stored source first, `row()` computing both portion fields through
  `valueMinorOf`, `toBreakdown` gating the residual row on the residual
  bucket) and `packages/core/src/accounting/composition.test.ts`'s
  "gives every open lot exactly one row, valued at the head rate"
  (the Strike row at 1,400,000 sats with a 400,000 portion and no residual
  row), "gives a basis-less-only source its own row with the portion equal
  to its total", "joins a stored source's basis-less inflow to its row as
  portion", "counts a recorded zero basis as basis-known", "keeps
  sourceless basis-less lots in one residual row" and "keeps a priced
  basis-less lot in its source's portion" cases, with
  `packages/core/src/contract/index.test.ts` parsing the real shape.
  `apps/web/src/app/(app)/_components/portfolio-breakdown.test.tsx`'s
  "calls out the basis-less portion inside a mixed source's row" and
  "renders a basis-less-only source under its label with the callout"
  cases hold the rendering, and `apps/web/playwright/portfolio.spec.ts`'s
  "attributes a basis-less lot to its stored source in the breakdown" case
  holds the scenario. The commands are the unit subsets
  `pnpm --filter @zk-sats/core exec vitest run src/accounting/composition.test.ts --coverage.enabled=false`
  and the `@zk-sats/web` equivalent for the breakdown, `pnpm lint` and
  `pnpm typecheck`.
- **The specification states the new rule in the same change.**
  `docs/design/field-lists/home.md` §Portfolio breakdown defines a source
  row over open sats basis-known and basis-less alike, states the portion's
  population and per-row-kind meaning, narrows the `unknownBasis` row to
  the sourceless residual and extends the row order to it; its shape table
  lists the two new fields and records `PORTFOLIO_BUCKET_KINDS` unchanged.
  The warnings table's `unknownBasis` row is untouched.
- **ADR-0041 stands outside the clauses superseded.** Rule 3's
  `unknownSource` rows, the aggregated warning population, the head-rate
  valuation, the rows-sum invariant, row identity and the no-price rule
  keep the force ADR-0041 gave them; only basis-first precedence for
  sourced lots, rule 2's recorded-basis qualifier and gets-no-row sentence,
  and the row order as scoped to the residual row give way.
- **Nothing is persisted**, as ADR-0041's §Consequences already held: no
  store, no Dexie version, no `schema-versions.md` row and no portfolio
  value written. The two new contract fields are read-time derivations, so
  no stored shape moves.
