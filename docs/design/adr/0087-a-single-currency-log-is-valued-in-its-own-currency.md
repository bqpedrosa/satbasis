# ADR-0087: A single-currency log is valued in its own currency

- Status: Accepted
- Date: 2026-12-02
- Issues: #223
- Reads: ADR-0034 (the valuation, its one log-wide comparability verdict, and the
  display-currency question it hands over), ADR-0027 (a receipt is produced
  unvalued and its `settlementCurrency` is chosen once, at creation), ADR-0014
  (`settlementCurrency` is source-owned, so a re-import overwrites it), ADR-0032
  (a statement import runs each wallet's receipt pass after its rows land),
  ADR-0017 (the demo ledger is a fixture and nothing in `apps/web/src` switches
  behaviour for a test), ADR-0046 (a value the view derives is not stored) and
  ADR-0019 (a stored shape is a schema version)
- Answers: ADR-0034 §"No FX"'s "**#223** owns the display-currency-versus-basis
  currency decision", and the three specification sentences that repeat the
  hand-off — `docs/design/field-lists/home.md`'s former unknown, `consolidated.md`
  unknown 7 and its `Resolved in #30` paragraph. ADR-0034's comparability
  verdict, its reference time and its no-FX rule stand; no accepted record is
  edited.

## Context

Two currencies are in play and only one of them is a choice. A **settlement
currency** is fixed per event — the fiat a cost was actually paid in
(`docs/design/glossary.md`, #30) — and a **display currency** is the lens the UI
values the stack in. ADR-0034 makes the two meet in one verdict: `unrealisedGain`
and `valueSeries` read every event's `settlementCurrency` against the series'
currency and answer `{ kind: "notComparable", currenciesPresent }` when they are
not all equal, so the gain is withheld and `Portfolio.notComparable` names the
currencies present. That refusal is correct — `valueMinor − costBasisMinor` is not
a number across currencies — and its cost is that a log recorded entirely in EUR
reports no gain under a USD preference, when the EUR pair is one request away.

The preference was also not only a lens. Both wallet writers stamped a new
event's `settlementCurrency` from `getPreferences().currency`, so switching the
preference and then running a wallet pass turned a well-recorded log into a
genuinely mixed one. Nothing rewrites a past receipt (ADR-0027), so the gain did
not come back when the preference was switched back.

ADR-0034 §"No FX" already refuses conversion — "another currency is another price
pair" (#32) — so the answer is to request the log's own pair, never to convert,
and the record that says so supersedes nothing.

## Decision

**A log whose events all name one supported currency is valued in that currency.**
`valuationCurrency(events, preference)` in `packages/core` is that rule and the
only place it is written:

- `{ kind: "ledger", currency }` when every event carries the same
  `settlementCurrency` and `SUPPORTED_CURRENCIES` holds it. `kind` records where
  the currency came from, not whether it differs: a log whose one currency equals
  the preference is `"ledger"` too, and behaves exactly as before.
- `{ kind: "preference", currency }` otherwise — an empty log, a log carrying two
  currencies, or one naming a currency no price series can hold. The currency is
  the preference value itself, never a hard-coded default.

A `LedgerEvent` cannot omit `settlementCurrency` (`ledgerEventBaseSchema` declares
`z.string().min(1)`), so the empty log is the only absence the function answers.

**The read path consumes the rule.** `usePortfolio` derives the currency from the
events it already loads and asks `usePriceSeries` for that pair; while the log is
pending it asks for the preference's pair, which the price card requests anyway.
`PortfolioCard` and `PortfolioBreakdown` render `snapshot.currency`, which
`derivePortfolioSnapshot` sets from the price series' currency, so no new prop and
no second valuation path exist. When the derived currency differs from the
preference, Home renders one `Portfolio.currencyCaption` naming it and linking to
`/settings`; the caption is keyed on that inequality, which is what leaves the
equal case identical to before. A mixed or unusable log keeps ADR-0034's refusal
unchanged.

**The write path consumes the same rule.** `readValuationCurrency` reads the
stored log and the preference, and both wallet writers —
`runWalletReceiptsBatch` and `runWalletScan` — default the currency they stamp a
new event with to it. Flipping the preference can therefore no longer mix a log.
The CSV import is untouched: a statement's `settlementCurrency` is the source's
fact and a re-import overwrites it (ADR-0014). The receipt pass an import runs
after its rows land (ADR-0032) is not the import: it reads the whole log through
`readValuationCurrency`, so the receipts it writes take the ledger's valuation
currency rather than the statement's, and the imported rows themselves keep the
statement's.

**Nothing is stored.** The currency is read from the events at render (ADR-0046):
no Dexie version, backup member, stored shape, repository port or route changes,
and the existing per-currency price cache holds two pairs when two are requested.

The preference keeps governing the price card and its chart, and remains the
valuation currency exactly where the log cannot decide one.

## Consequences

- **The rule is one function with one test file.**
  `packages/core/src/accounting/valuation-currency.test.ts` holds the single
  supported currency, the empty log, the mixed log, the unsupported currency, the
  equal-to-preference case and that the call mutates neither its argument nor
  module state; `pnpm --filter @zk-sats/core test:unit` runs it.
- **The read path is held by the hook's cases.**
  `apps/web/src/hooks/use-portfolio.test.tsx`'s "requests the currency the log
  records and reports its provenance" and "asks for the preference's pair while
  the log is still pending"; the rendered figures are held by
  `apps/web/src/app/(app)/_components/portfolio-card.test.tsx`'s "renders every
  fiat figure in the snapshot's currency" and
  `apps/web/src/app/(app)/_components/portfolio-section.test.tsx`'s "values a log
  recorded in another currency in that currency and captions it" and "renders no
  currency caption when the log's currency is the preference".
- **The write path is held by the writers' cases.**
  `apps/web/src/lib/valuation-currency.test.ts` proves the reader;
  `apps/web/src/lib/wallet-receipts-batch.test.ts`'s "stamps a receipt in the
  currency the log records under a different preference" also holds that
  `unrealisedGain` stays `comparable` with a non-null gain after the pass; and
  `apps/web/src/lib/wallet-scan-run.test.ts`'s "stamps the receipts it writes in
  the log's currency" holds the scan's forwarding.
- **The browser path is a case, not a claim.**
  `apps/web/playwright/portfolio.spec.ts` drives three: "values a EUR log in EUR
  under a USD preference and captions the divergence" (the EUR figures, the
  caption's `/settings` link, the EUR price request, a USD price card and no
  error-typed console message), "keeps the EUR gain when the preference switches
  to USD" (the preference flip, which is the ticket's own scenario) and
  "withholds the gain of a log recorded in two currencies" (ADR-0034's refusal,
  kept by a mixed log). `pnpm test:integration` runs them through the MSW
  handlers; no price row is seeded, so each case reads the pair it requested.
- **The demo seed is the two-currency case, with no switch.** The demo ledger is
  EUR (`packages/core/src/fixtures/ledger.ts`) while `DEFAULT_CURRENCY` is `"USD"`
  (`apps/web/src/lib/currency.ts`), so a first run is a EUR portfolio beside a USD
  price card and no test-only lever is added (ADR-0017).
- **The specification and the copy agree with the rule.**
  `docs/design/field-lists/home.md`, `consolidated.md` and `docs/design/glossary.md`
  name the ledger's valuation currency and its three fallbacks, and
  `Settings.preferences.currencyHelp` says the preference governs the price card
  and its chart rather than the portfolio.
- **What stays out of scope.** A log already carrying two currencies is not
  repaired or migrated and keeps its withheld gain; per-source currencies, FX
  conversion, cross rates, realised P&L and valuing a transfer at its own instant
  are untouched; and whether the cache should hold two pairs is a decision the
  per-currency cache already answers.
