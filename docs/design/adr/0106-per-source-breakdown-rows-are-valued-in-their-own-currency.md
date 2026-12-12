# ADR-0106: Per-source breakdown rows are valued in their own currency

- Status: Accepted
- Date: 2026-12-12
- Issues: #587
- Supersedes: ADR-0087 §Consequences' "What stays out of scope" clause
  (`docs/design/adr/0087-a-single-currency-log-is-valued-in-its-own-currency.md:132-134`,
  "per-source currencies, FX conversion, cross rates, realised P&L and
  valuing a transfer at its own instant are untouched") as scoped to
  per-source currencies only; and ADR-0041's head-rate clause
  (`docs/design/adr/0041-the-breakdown-has-two-unknown-buckets.md:87-88`,
  "Each row's `valueMinor` is that row's sats at the head rate in the series'
  currency") and ADR-0102 §2/§4's same-head-rate clauses
  (`docs/design/adr/0102-basis-less-lots-are-attributed-to-their-source.md:52-54,75-77`)
  as scoped to stored-source rows. ADR-0087's log-wide rule, ADR-0034's
  comparability verdict, reference time and no-FX rule, ADR-0041's
  population, row identity, order, rows-sum invariant and no-price rule,
  ADR-0102's basis-before-source attribution and portion fields, and the
  realised element of ADR-0088/ADR-0097 stand by name; no accepted record is
  edited.
- Reads: ADR-0087 (the log-wide valuation rule applied per source here),
  ADR-0034 (the one money rule, the head price point, §"No FX"),
  ADR-0041 (the breakdown's buckets and invariant), ADR-0102 (a stored
  source resolved before basis, the portion fields),
  `docs/design/field-lists/home.md` §Portfolio breakdown,
  `docs/design/glossary.md`

## Context

ADR-0087 values the whole log in one currency: `valuationCurrency` over every
event, one price series, and a gain withheld unless the log is comparable.
Its §Consequences left "per-source currencies … untouched", and ADR-0041 /
ADR-0102 struck every breakdown row at that single series' head rate. A log
holding one EUR source and one USD source therefore rendered both rows in the
headline currency at the headline rate, naming a figure in a currency the
source never settled in.

For #587 the maintainer decided on 2026-12-12: per-source valuation now, and
the FX-converted (or otherwise combined) headline decided separately later.
That decision supersedes ADR-0087's per-source clause for this change and
nothing else: no conversion, cross rate or cross-currency sum is introduced,
and the headline keeps ADR-0087/ADR-0034's rule exactly.

## Decision

1. **Each stored-source row's currency is `valuationCurrency` scoped to that
   source.** In `composePortfolio`
   (`packages/core/src/accounting/composition.ts`) the currency of a
   stored-source row is
   `valuationCurrency(events with sourceId = the row's source, preference).currency`:
   `{ kind: "ledger", currency }` when those events name one
   `SUPPORTED_CURRENCIES` currency, `{ kind: "preference", currency }` — the
   preference itself — when they are empty, name two currencies, or name an
   unsupported one. A `wallet` source reads its events' recorded
   `settlementCurrency` by the same rule, with no claim that the value is
   source-owned (ADR-0014); wallet writers' stamping is unchanged. The
   `unknownSource` rows and the residual `unknownBasis` row are not sources:
   they carry the headline snapshot currency (`prices.currency`).
2. **Each stored-source row is struck at its own currency's head rate.** Its
   `valueMinor` is its `sats` floored in `BigInt` at the head rate of its own
   currency's price series (ADR-0034's money rule), and its
   `unknownBasisValueMinor` portion is the same portion at that same
   per-source head rate — never a second price and never
   row-value-minus-known-value. The two unknown row kinds keep the headline
   series' head rate. With no usable price point in any required currency
   the breakdown is empty while the warnings are still produced, mirroring
   ADR-0041's no-price rule.
3. **The contract carries the row's currency.** `PortfolioSourceBreakdown`
   gains one required `currency` field beside
   `sats`/`valueMinor`/`unknownBasisSats`/`unknownBasisValueMinor` in
   `portfolioSourceBreakdownSchema` (`packages/core/src/contract/index.ts`),
   carried by every row kind. The breakdown renders each row's figures
   formatted in that row's `currency` through `@/lib`'s `Intl` formatters at
   minor scale; source rows no longer borrow `snapshot.currency`.
4. **`composePortfolio` takes the preference and the series by currency.**
   `PortfolioInputs` gains `preference: Currency` and
   `seriesByCurrency` (the fitted per-currency price cache of ADR-0087 holds
   them); the headline `prices` series is unchanged and is also the fallback
   entry for its own currency. `derivePortfolioSnapshot` passes them through;
   its headline calls (`valueSeries`, `unrealisedGain`, `realisedPnl`) keep
   the single headline series.
5. **The web read path requests each distinct required currency once.**
   `requiredPriceCurrencies` beside `derivePortfolioSnapshot` derives the
   headline currency plus each stored source's scoped currency,
   deduplicated. `usePortfolio` fetches them through the one per-currency
   query (`QUERY_KEYS.price.series(currency)`, the `usePriceSeries` query
   options shared with `useQueries`), derives no snapshot while any required
   series is pending, and a failed required read yields no snapshot, as the
   single-series gate did.
6. **The headline is untouched.** `valuationCurrency` over the whole log,
   `valueSeries`, the comparability verdict, the withheld gain and
   `Portfolio.notComparable` on a mixed log, `Portfolio.currencyCaption`,
   and the price card's own pair read exactly as ADR-0087/ADR-0034 left
   them. Per-source figures are never summed, converted or cross-rated into
   any headline figure: a log recorded in EUR at one source and USD at
   another still withholds the headline gain while its source rows each show
   their own currency's figure. The realised element of ADR-0088/ADR-0097
   (the recorded-proceeds sum, the unsigned cost reading, the whole-reading
   withhold, `Portfolio.notComputed`) is unchanged, and no no-proceeds row
   gains a signed `−basis` figure (ADR-0097 §Non-goals, ADR-0043).
7. **Population, identity and invariants stand.** The same open lots at the
   headline reference time, `bucketLots` attribution per ADR-0102, row
   identity `kind` + `sourceId`, the existing row order, and
   `Σ breakdown[].sats = holdingsSats`. Only the rate and currency a source
   row is struck in change; no per-source `valueMinor` sum is asserted or
   rendered.
8. **Nothing is stored** (ADR-0046): no Dexie version, `.zksats` member,
   persisted breakdown, repository port, `apps/api` route or stored shape
   changes. The per-source currency, rates and rows are derived at read.

## Consequences

- **The derivation is held by the core cases.**
  `packages/core/src/accounting/composition.test.ts`'s "values each
  stored-source row at its own currency's head rate" (one EUR source and one
  USD source struck at their own head rates, the two unknown row kinds on
  the headline rate, the portion at the per-source rate), the mixed-source
  and unsupported-source fallbacks to the preference, and the no-usable-price
  case in a required currency; `packages/core/src/contract/index.test.ts`
  parses the real shape including `currency`. The commands are the unit
  subsets `pnpm --filter @zk-sats/core exec vitest run
  src/accounting/composition.test.ts src/contract/index.test.ts
  --coverage.enabled=false`, `pnpm lint` and `pnpm typecheck`.
- **The read path is held by its cases.**
  `apps/web/src/lib/portfolio-snapshot.test.ts` (series consumed by currency;
  headline and realised unchanged on a mixed log, `requiredPriceCurrencies`
  deduplication) and `apps/web/src/hooks/use-portfolio.test.tsx` ("requests
  each distinct per-source currency once and derives no snapshot while one
  is pending").
- **The rendering is held by its cases.**
  `apps/web/src/app/(app)/_components/portfolio-breakdown.test.tsx` formats
  each row in its own `currency`, and `apps/web/playwright/portfolio.spec.ts`'s
  "renders each source row in its own currency while the headline withholds
  the gain" holds the scenario: one EUR source and one USD source, each row
  in its own currency, `Portfolio.notComparable` on the headline.
- **The specification states the rule in the same change.**
  `docs/design/field-lists/home.md` §Portfolio breakdown states the per-row
  currency and per-source head rate and lists the new field;
  `docs/design/glossary.md` keeps **Ledger valuation currency** for the
  headline and gains the per-source currency definition.
- **ADR-0041 and ADR-0102 stand outside the clauses superseded.** Their
  population, attribution, row identity and order, the rows-sum invariant,
  the warnings and the no-price rule keep the force those records gave them;
  only the single headline head rate for stored-source rows gives way.
- **The FX headline is deferred, not decided.** No figure, rate or sum in
  this change converts between currencies; a combined headline needs its own
  decision and record later.

## Non-goals

- **An FX-converted or otherwise combined headline.** Conversion, cross
  rates and any cross-currency sum are out of scope, decided separately
  later; ADR-0034 §"No FX" stands for the headline.
- **A signed `−basis` loss figure for no-proceeds rows.** Already refused by
  ADR-0097 (§1, §Non-goals) and ADR-0043; the unsigned cost reading stays.
- **Rebuilding the realised element.** Already landed by ADR-0088 (#495) and
  ADR-0097 (#546); this change holds it unchanged.
- **Any storage change.** Derived at read only (ADR-0046); wallet writers'
  currency stamping unchanged.
