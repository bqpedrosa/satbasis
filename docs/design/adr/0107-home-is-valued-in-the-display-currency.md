# ADR-0107: Home is valued in the display currency

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-12
- Issues: #591 (part of #589; spec #590)
- Supersedes: ADR-0034 §"Comparability is one log-wide verdict" and §"No FX"
  (`docs/design/adr/0034-a-stack-is-valued-from-the-log-in-minor-units.md` —
  "Nothing here converts… A differing currency is refused, never converted");
  ADR-0087's ledger-valuation-currency *display* rule only
  (`docs/design/adr/0087-a-single-currency-log-is-valued-in-its-own-currency.md`
  §Decision — `valuationCurrency` choosing the portfolio/headline currency, a
  mixed log refused for display, and `Portfolio.currencyCaption` keyed on
  ledger-versus-preference difference); ADR-0106 Decisions 1–3 and 6,
  Decision 7's final sentence — "no per-source `valueMinor` sum is asserted
  or rendered" — as scoped to the value sum (Decision 7's population,
  identity, row order and `Σ breakdown[].sats = holdingsSats` invariant
  stand), its
  FX-headline §Non-goals bullet and its closing §Consequences bullet ("The FX
  headline is deferred, not decided")
  (`docs/design/adr/0106-per-source-breakdown-rows-are-valued-in-their-own-currency.md`);
  ADR-0088 §"The currency verdict is per realisation" and §"The card"'s
  card-currency aggregate/withhold
  (`docs/design/adr/0088-realised-pnl-is-read-from-the-lots-a-disposal-drew.md`);
  and ADR-0097 Decision §2's currency gating of the realised element
  (`docs/design/adr/0097-a-no-proceeds-row-shows-its-cost-and-an-asserted-receipt-withholds.md`).
  No accepted record is edited.
- Reads: ADR-0014 (recorded `amountMinor`/`settlementCurrency` are
  source-owned), ADR-0027 (a stored basis is never rewritten), ADR-0034 (the
  one money rule, the head price point, the derived estimate),
  ADR-0041/ADR-0102/ADR-0106 (the breakdown's population and invariants),
  ADR-0043 (a recorded zero is a figure), ADR-0046 (derived values are not
  stored), ADR-0080 (a restore leaves caches where they were), ADR-0088 and
  ADR-0097 (the realised reading), `docs/design/glossary.md`,
  `docs/design/field-lists/home.md`, `docs/design/field-lists/activity.md`

## Context

ADR-0034 refused conversion and withheld the whole gain on a mixed-currency
log, ADR-0087 valued the log in its own currency for display, ADR-0106 valued
each breakdown source row in that source's currency and deferred the FX
headline, and ADR-0088/ADR-0097 withheld realised gains whose lots spanned
currencies. Spec #590 decided the replacement: Home is struck entirely in the
display-preference currency, converting each lot's recorded basis once at its
acquisition-date rate. This record is that decision; it invents no convention
spec #590 did not fix, and it decides none of the later epic tickets' shapes.

## Decision

1. **Home is struck entirely in the display-preference currency.** The
   headline value, cost basis, gain, breakdown rows and realised figures are
   all denominated in the saved display preference. `valuationCurrency` no
   longer chooses the portfolio or headline currency for display, and a mixed
   log is no longer refused for display. ADR-0087's *display* rule and
   ADR-0034's comparability verdict are superseded (above).
2. **The write path stands.** `readValuationCurrency` still stamps new wallet
   events in the ledger-or-preference currency, and the CSV import keeps the
   statement's source-owned currency (ADR-0014). Superseding ADR-0087's
   display rule does not touch either writer.
3. **Each lot's recorded basis converts once, at acquisition, and is frozen
   for that reading.** A lot's *converted basis* is its recorded basis
   expressed in the display currency at the FX rate for the lot's acquisition
   date, under ADR-0034's one money rule (quantise the rate, floor in
   `BigInt`). It is never reconverted at today's rate. Conversion is derived
   at read: no converted amount, per-transaction rate or gain figure is
   stored, no stored event is rewritten, and a corrected re-imported recorded
   amount flows through conversion automatically (ADR-0014, ADR-0046 stand).
4. **The unrealised gain splits Trading212-style, and sums exactly.** The
   total gain is struck in the display currency. The **BTC component** is the
   local-currency price gain — the lot's value at the head BTC price in its
   recorded currency, minus its recorded basis — converted at the current FX
   rate (the head of the FX series). The **FX impact** is the residual on the
   recorded basis, the part attributable to currency movement since
   acquisition, defined as the total minus the BTC component so that
   BTC component + FX impact = total gain by construction. Lots already
   denominated in the display currency and estimated lots carry €0 FX impact.
5. **Estimated lots are struck directly in the display currency and are never
   FX-converted.** An estimated basis (ADR-0034's derived estimate, and a
   stored `estimated` provenance) reads in the display-preference currency
   with €0 FX impact; no rate is applied to it. Known and estimated remain
   split wherever cost basis or gain appears, and estimated basis is named
   per source on Home, the per-source figures summing to the total estimated
   basis in coverage.
6. **Breakdown rows are struck in the display currency and sum to the
   headline.** Every row kind's `currency` is the display preference; each
   row is struck at the display currency's head BTC price, including its
   `unknownBasisValueMinor` portion. The rows' `valueMinor` sum to the
   headline value, alongside the existing `Σ breakdown[].sats =
   holdingsSats`. ADR-0106 Decisions 1–3 and 6, and Decision 7's final
   sentence ("no per-source `valueMinor` sum is asserted or rendered") as
   scoped to the value sum, are superseded; ADR-0106's, ADR-0041's and
   ADR-0102's population, row identity, row order, warnings, no-price rule
   and `Σ breakdown[].sats = holdingsSats` stand by name.
7. **Realised figures convert at their own dates and are not withheld for
   currency.** Proceeds convert at the disposal event's date rate; each drawn
   lot's basis converts at that lot's acquisition-date rate. The no-proceeds
   cost reading shows the converted basis in the display currency and is not
   withheld for drawing lots in another currency. ADR-0088
   §"The currency verdict is per realisation", §"The card"'s card-currency
   aggregate/withhold, and ADR-0097 Decision §2's currency gating are
   superseded. ADR-0088's which-events-realise reading,
   `proceedsMinor`/`gainMinor` remaining `null` when no proceeds are recorded,
   `unbackedSats` and the coverage partition stand by name, and ADR-0097
   §3–§4 — an asserted `estimated` receipt withholding the `unpaired` verdict
   — stands entire.
8. **The rate source and lookup are fixed.** Rates are ECB daily reference
   rates via Frankfurter. The rate for a lot is the nearest published rate at
   or before the lot's date (the prior business day for weekends and
   holidays). No triangulation beyond the supported direct/inverted pairs and
   no currencies beyond `SUPPORTED_CURRENCIES` are introduced.
9. **Comparability is retired; the no-rate fallback is unknown coverage.** A
   lot with no usable rate at or before its date falls into the existing
   unknown coverage population rather than withholding the whole reading, and
   no figure renders `Unavailable` for currency-mixing reasons. Per-field
   fallbacks:
   - recorded amount in the display currency: no conversion, €0 FX impact;
   - estimated lot: struck directly in the display currency, never converted;
   - no usable rate at or before the lot's date: unknown coverage (above);
   - no usable price point: no reference and no gain, never zero (ADR-0034
     stands);
   - a recorded zero basis stays known (ADR-0043, via ADR-0034).
10. **The FX cache is append-only.** A refresh appends only new business days
    and never rewrites a cached date, so a frozen acquisition-date conversion
    cannot change under a later refresh. ADR-0080 stands by name: a restore
    leaves caches where they were, and the FX cache is treated as the price
    cache is. The cache's freshness window is not decided here.
11. **Every converted figure is a display valuation, not tax-grade,** and is
    labelled as such wherever it renders.

## What stands, by name

- ADR-0014 — recorded `amountMinor`/`settlementCurrency` are source-owned; a
  re-import overwrites them and conversion follows the corrected value.
- ADR-0027 — a stored basis is never rewritten.
- ADR-0046 — a derived value is not stored: no converted amount or
  per-transaction rate is persisted.
- ADR-0080 — a restore leaves caches where they were; the FX cache is treated
  as the price cache is.
- ADR-0034 — the one money rule, the reference time (head price point), the
  derived-estimate-never-written rule and the coverage populations stand.
- ADR-0087 — `readValuationCurrency` wallet-writer stamping and the CSV
  import's source-owned currency stand; only its display rule is superseded.
- ADR-0106/ADR-0041/ADR-0102 — population, row identity, order, warnings,
  no-price rule and `Σ breakdown[].sats = holdingsSats` stand; ADR-0106
  Decision 7 stands except its final sentence, superseded above as scoped
  to the value sum.
- ADR-0088 — which events realise, `proceedsMinor`/`gainMinor` `null` when no
  proceeds are recorded, `unbackedSats` and the coverage partition stand.
- ADR-0097 — §3–§4 stands entire.

## Consequences

- **The specification states the readings in the same change.**
  `docs/design/glossary.md` defines display currency as the saved preference
  governing Home's headline figures, converted basis, FX impact and the BTC
  component, and retires the ledger/per-source valuation currencies as
  display readings; `docs/design/field-lists/home.md` states the converted
  cost basis, the gain split, the breakdown reading, the estimated-by-source
  caption and the realised conversion;
  `docs/design/field-lists/activity.md` states the Event detail sheet's
  estimated-receipt and converted-lot inputs; and
  `docs/design/field-lists/consolidated.md` carries no sentence left stating
  a superseded ledger-valuation reading as current.
- **No accepted record is edited.** `git diff --stat` over
  `docs/design/adr/` names this record and its index row only; the
  superseded clauses above stand in their records as history.
- **The checks are the whole-tree ones.** `pnpm lint` and `pnpm typecheck`
  run over a fresh checkout (`pnpm lint` decided by CONTRIBUTING.md §9.3);
  this change touches no source, so no unit or integration subset applies.
- **Later epic tickets own the implementation shapes** named in §Non-goals;
  this record's evidence is the specification above, openable in a fresh
  checkout.

## Non-goals

- **The core conversion, the `GainFigure` contract shape, the ECB/Frankfurter
  relay route, the Dexie FX store shape and its freshness window, and the
  Home/Activity rendering and message catalogue** — later tickets of epic
  #589; none is decided here beyond the append-only and derived-at-read rules
  above.
- **Editing any accepted ADR record** — refused by the append-only rule in
  `docs/design/adr/README.md`; a later record supersedes by name.
- **Tax-grade treatment of converted figures** — refused by spec #590;
  every converted figure is a display valuation, not tax-grade.
