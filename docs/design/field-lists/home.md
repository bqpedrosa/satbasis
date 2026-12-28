# Field list — Home

Per-screen field list for `apps/web/src/app/(app)` (the Home dashboard),
required by #42 and consumed by #43 ("Consolidate the API contract and field
list").

Value sources use #34's vocabulary: **event log**, **derived**, **fetched**,
**cached**, **user input**. Fixed text is **static copy**.

## Scope of this pass

#42 builds the screen against MSW handlers. `usePriceSeries` reads the
device-local price cache first and fetches the relay only when the stored row is
stale or absent; `usePortfolio` derives its snapshot from the local event log, the
stored sources and that series with the accounting engine in `packages/core`
(ADR-0034, ADR-0041), so the contract here is the price series, the event log and
the sources store, plus the range and currency inputs.

`range` is a URL parameter shared with the rest of the app; `currency` is a user
preference read from local storage. It is the display currency, and since
ADR-0107 it is the currency the whole portfolio is struck in: headline value,
cost basis, gain, breakdown rows and realised figures all read in the
preference, each recorded basis converted once at its acquisition-date rate.
No figure is struck in the log's own currency for display.

## Screen

| Element | Value | Source |
| --- | --- | --- |
| Page title | `Shell.nav.home` | static copy |
| Range selector: options | `RANGE_OPTIONS` (`1D`, `1W`, `1M`, `1Y`, `ALL`) | static list (`packages/core`) |
| Range selector: value | `range` URL parameter, default `DEFAULT_RANGE` | user input |
| Range selector: aria label | `Range.label` | static copy |
| Range selector: option labels | `Range.options.*` | static copy |
| Mobile view selector: visibility | rendered only below `md`, directly below the range selector, and hidden from `md` up where Portfolio and Price stack | derived (viewport breakpoint) |
| Mobile view selector: options | `HomeTabs.portfolio` (`Portfolio`) and `HomeTabs.price` (`Price`), in a `role="tablist"` named `HomeTabs.label` | static copy |
| Mobile view selector: selected state | `Portfolio` selected on load; the selected tab carries `aria-selected="true"` and the roving `tabIndex`, labels the visible `role="tabpanel"`, and ArrowLeft/ArrowRight/Home/End move focus and selection; only the selected section renders | user input |
| Mobile view selector: storage | component state, never a URL parameter, reset to `Portfolio` on load | user input |

### Portfolio section

| Element | Value | Source |
| --- | --- | --- |
| Loading state | skeleton | static copy |
| Error message | `Portfolio.error`, or `Portfolio.offline` when offline; reached only when the price cache holds no series and the derivation has no reference | static copy + derived (`navigator.onLine`) |
| Retry button | `Portfolio.retry` | static copy |
| Empty title | `Portfolio.emptyTitle` | static copy |
| Empty description | `Portfolio.emptyDescription` | static copy |
| Empty "add source" link | `Portfolio.addSource`, target `/sources` | static copy |
| Currency caption | none: `Portfolio.currencyCaption` does not render. There is no ledger-versus-preference caption, because every figure is struck in the display preference (ADR-0107 supersedes ADR-0087's display rule); the writer-side `readValuationCurrency` stamping is not a caption and renders nothing here | static copy + derived |

### Portfolio card

| Element | Value | Source |
| --- | --- | --- |
| Title | `Portfolio.title` | static copy |
| Summary cards: columns and figure wrapping | from `md` up, the three summary cards (`Gain vs cost basis`, `Realised P&L`, `Change over range`) choose their column count from the summary region's own inline size through a CSS container query — one or two columns when the container is narrow, three when it fits three — with no viewport `sm:` rule governing the columns; below `md`, the summary region holds only the range-change card in a single-column grid and the unrealised-gain and realised-P&L cards stack in a single column inside the mobile Cost basis & P&L disclosure; each value+percent row wraps inside its own card (`flex-wrap` with `min-w-0`) rather than crossing the card edge or the gap between cards | derived (container query from `md` up, `docs/design/shell.md` "Shared pagination pager") |
| Mobile cost-basis disclosure | rendered only below `md` (the shell's `useIsMobile` breakpoint): a collapsed-by-default button labelled `Portfolio.costBasisDisclosure` ("Cost basis & P&L") with `aria-expanded` and `aria-controls` naming its region. Total value, holdings, freshness/coverage and the range-change figure stay visible outside it; the cost-basis figure, the Known/Estimated figures and their definition controls, the display-valuation warning, the unrealised-gain card (including BTC component and FX impact) and the realised-P&L card sit in the region stacked in one column, hidden until expanded and kept in the tree with nothing dropped or duplicated. From `md` up no disclosure renders and the same figures stay in flow. | derived (viewport breakpoint) |
| Total value | `DerivedPortfolioSnapshot.totalValueMinor`: the counted holdings (`DerivedPortfolioSnapshot.sats`) struck at the head usable price point's rate with ADR-0034's floor arithmetic — the gain figure's `valueMinor` — formatted fiat; never `points.at(-1).valueMinor`, so when an applied correction's instant or an unexplained exclusion's `checkedAt` final-walk bound is newer than the head the total reads the counted lots at the head rate while the chart's last point still ends at the head (ADR-0116), and an unexplained exclusion's own applied instant is the acquisition time of its drawn lots (ADR-0122); it coincides with the chart's last point when no final-walk bound passes the head; `Portfolio.unavailable` when there is no usable price point (holdings none, or no point in the window) | derived (`unrealisedGain` over the counted lots, ADR-0034/ADR-0116) |
| Holdings (BTC and sats) | `DerivedPortfolioSnapshot.sats`; `Portfolio.unavailable` when the engine reports none | derived (`valueSeries`) |
| Freshness line | `Portfolio.freshness` with `DerivedPortfolioSnapshot.reference.timestamp` formatted (`dateStyle: "medium"`, `timeStyle: "short"`) and `reference.ageMs` formatted as a past age at the largest whole unit the distance reaches — `minute` under an hour, `hour` under a day, `day` from a day on, rounded to that unit, so a zero distance reads as zero minutes rather than a relative label — which is the unit convention `sources.md` states for a wallet's age; renders only while `reference` is non-null, which includes a head earlier than the ledger's first event, where the value beside it is `Portfolio.unavailable` | derived (`referenceTime`) |
| Cost basis | `DerivedPortfolioSnapshot.costBasisMinor`, the gain figure's own basis: the converted basis in the display preference — each lot's recorded basis converted once at its acquisition-date rate and frozen for that reading, the known/estimated split retained beside it; `Portfolio.unavailable` only when no usable price point exists, never for mixed currencies (ADR-0107; ADR-0034's money rule stands) | derived (`unrealisedGain`) |
| Unrealised gain: absolute | `DerivedPortfolioSnapshot.gain.gainMinor`, the total gain in the display currency; `Portfolio.unavailable` only when no usable price point exists, never for mixed currencies | derived (`unrealisedGain`) |
| Unrealised gain: BTC component | the price component of the split: the local-currency price gain (value at the head BTC price in each lot's recorded currency minus its recorded basis) converted at the current FX rate, the head of the FX series; a separate figure in the display currency (ADR-0107) | derived (`unrealisedGain`) |
| Unrealised gain: FX impact | the residual component on the recorded basis — total gain minus the BTC component — a separate figure in the display currency, so BTC component + FX impact = total gain exactly; €0 for lots already in the display currency and for estimated lots — including a statement-lag candidate whose carried exchange-lot basis converted once at its drawn acquisition date, which still resolves estimated and carries no FX impact | derived (`unrealisedGain`) |
| Unrealised gain: percent | `DerivedPortfolioSnapshot.gain.percent`; omitted with the gain | derived (`unrealisedGain`) |
| Unrealised gain: direction icon | sign of `gain.gainMinor`; omitted with the gain | derived |
| Known / Estimated figures | `Portfolio.costBasisKnown` with `DerivedPortfolioSnapshot.coverage.knownBasisMinor` and `Portfolio.costBasisEstimated` with `coverage.estimatedBasisMinor`, each formatted fiat in the display currency at minor scale; both figures render under Cost basis while `costBasisMinor` is non-null — inside the mobile Cost basis & P&L disclosure below `md` and always visible in flow from `md` up — never folded into or behind the definition affordance | derived (`unrealisedGain` → `resolveEstimatedBasis`) |
| Known / Estimated definition affordance | a focusable button beside each of the Known and Estimated labels (`Portfolio.costBasisKnownInfo` / `Portfolio.costBasisEstimatedInfo` as its accessible name), operable by hover, by tap (click) and by keyboard focus; opening it shows `Portfolio.costBasisKnownDefinition` (recorded statement basis, user-entered basis, or a basis carried across a pair) or `Portfolio.costBasisEstimatedDefinition` (price at receipt for lots with no recorded basis, or the recorded basis of the exchange lots a statement-lag correction assumes moved the receipt, derived at read and never written; ADR-0034, ADR-0136) in a tooltip overlay anchored to its info icon, with no in-flow row, while the figures stay visible | static copy |
| Display valuation warning | `Portfolio.displayValuation`; renders beside the Known/Estimated split whenever a cost basis figure renders — inside the mobile Cost basis & P&L disclosure below `md`, hidden until expanded, and always visible in flow from `md` up — never folded into, or behind, the definition affordance (ADR-0107) | static copy |
| Estimated-basis caption / by source | none: the block under the price is removed. `Portfolio.coverageEstimated` and `Portfolio.coverageEstimatedBySource` do not render, and per-source estimated detail lives only in Breakdown by source (`#631`'s groups when they land) | derived (`unrealisedGain` → `resolveEstimatedBasis`) |
| Statement-pending caption | none on the card: `Portfolio.coverageStatementPending` does not render. The datum `EstimatedBasisBySource.statementPendingSats` — the summed remaining sats of its lots that resolve `estimated` and are candidates of an applied statement-lag correction (ADR-0111), including candidates whose carried exchange-lot basis and receipt-date fallback combine into one estimated figure (ADR-0136), `0` when none — stays computed on the snapshot; a candidate whose carried exchange-lot basis needs a missing acquisition-date FX rate or whose receipt-date fallback needs a missing usable price point resolves `unknown` (ADR-0136) and enters no estimated row or statement-pending sats; only its card caption goes | derived (`unrealisedGain` → `resolveEstimatedBasis`, `composePortfolio`) |
| Unknown-basis caption | `Portfolio.coverageUnknown` with `DerivedPortfolioSnapshot.coverage.unknownSats`, formatted sats; the coverage block (`portfolio-coverage`) renders only while `unknownSats > 0`, containing only this line | derived (`unrealisedGain` → `resolveEstimatedBasis`) |
| Not-comparable message | none: `Portfolio.notComparable` does not render. The log-wide comparability verdict is retired (ADR-0107 supersedes ADR-0034 §"Comparability is one log-wide verdict"); a lot with no usable FX rate at or before its date falls into the unknown coverage population (`Portfolio.coverageUnknown`) instead of withholding the gain, and no figure renders `Portfolio.unavailable` for currency-mixing reasons | derived (`unrealisedGain` → coverage) |
| Realised P&L: figure | the sum of `DerivedPortfolioSnapshot.realised`'s `gainMinor` over the rows whose `proceedsMinor` is non-null, struck in the display currency: each row's proceeds converted at the disposal event's date rate and each drawn lot's basis at that lot's acquisition-date rate, formatted as a signed fiat delta at minor scale; currency mismatch converts rather than withholding (ADR-0107 supersedes ADR-0088's per-realisation verdict and card-currency aggregate) | derived (`realisedPnl`) |
| Realised P&L: cost caption | `Portfolio.realisedCost` with the summed converted `basisMinor` of the rows that record no proceeds, in the display currency at minor scale, unsigned; renders while no row records proceeds, and is not withheld for drawing lots in another currency (ADR-0107 supersedes ADR-0097 §2's currency gating; ADR-0097 §§3–4 stand) | derived (`realisedPnl` → `Realisation.basisMinor`) |
| Realised P&L: unbacked sats | `Portfolio.realisedUnbacked` with the same rows' summed `unbackedSats`, formatted sats; renders beside the cost caption and only while that sum is greater than zero (ADR-0097) | derived (`realisedPnl` → `Realisation.unbackedSats`) |
| Realised P&L: no-disposal caption | `Portfolio.notComputed`; renders when no row records proceeds and no no-proceeds row carries a drawn basis to show as cost | static copy |
| Realised P&L: withheld caption | none for currency reasons: `Portfolio.realisedWithheld` does not render over a currency mismatch, a recorded-proceeds row drawing lots in another currency, or a no-proceeds row drawing lots in another (ADR-0107); `proceedsMinor`/`gainMinor` remain `null` only for rows recording no proceeds — no consideration is invented (ADR-0088, ADR-0043 stand) | derived (`realisedPnl`) |
| Range change: absolute | `buildPortfolioRangeView(snapshot, range, snapshot.reference.timestamp).change.absolute`: the right edge is the snapshot's reference timestamp, and with `reference` null the view is empty with no clock-derived edge | derived (`referenceTime`) |
| Range change: percent | the same view's `change.percent` | derived (`referenceTime`) |
| Range change: direction icon | sign of `change.absolute` | derived |
| Change insufficient-data label | `Portfolio.insufficientData` | static copy |
| Value chart: points | `…change` view's `points`, downsampled LTTB | derived |
| Value chart: x-axis | `PortfolioValuePoint.timestamp`, formatted per range | derived |
| Value chart: tooltip timestamp | `PortfolioValuePoint.timestamp` | derived |
| Value chart: tooltip value | `PortfolioValuePoint.valueMinor` | derived |
| Value chart: series label | `Portfolio.chartSeries` | static copy |
| Value chart: aria label | `Portfolio.chartLabel` | static copy |

### Portfolio breakdown

| Element | Value | Source |
| --- | --- | --- |
| Title | `Portfolio.breakdownTitle` | static copy |
| Mobile breakdown disclosure row | rendered only below `md`: a collapsed-by-default one-line button labelled `Portfolio.breakdownTitle` with `Portfolio.breakdownSummary` carrying the source count (the number of breakdown rows), `aria-expanded` and `aria-controls` naming its region; expanding reveals the unchanged card content — the existing per-row labels, sats/value/observed/uncounted lines and no-recorded-basis Activity links. From `md` up no row renders and the card is shown. | static copy + derived (viewport breakpoint) |
| Desktop grid placement | from `lg` up Breakdown and Warnings share the two-column grid while warnings exist; when there are no warnings no warnings card or row renders and Breakdown spans both `lg` columns | derived (warnings list) |
| Source row label | the stored `Source.label` of the source the row groups; the store wins over the lot's remembered `sourceLabel` | derived (event log + sources store) |
| Source row kind | the stored `Source.kind`; one row per stored source holding open sats, basis-known and basis-less alike | derived (event log + sources store) |
| Per-row basis-less portion | `PortfolioSourceBreakdown.unknownBasisSats` (sats) and `PortfolioSourceBreakdown.unknownBasisValueMinor` (the same portion at the display currency's head rate, for every row kind including the unknown kinds; ADR-0107): for a source row, the summed `satsRemaining` of that source's open lots with `basisMinor === null` (`0` when none; a recorded zero basis counts as known); `0` on an `unknownSource` row; equal to `sats` on the residual `unknownBasis` row. Beside the portion, `PortfolioSourceBreakdown.unknownBasisOriginEventIds` carries the `acquisitionEventId`s of exactly the open `basisMinor === null` lots contributing to it — each id once, in the lots' walk (acquisition) order, including a lot with no usable price and excluding stored-`estimated`, recorded-zero and basis-known lots and lots closed to zero remaining. It is `[]` where the portion is `0` (every `unknownSource` row included) and holds the sourceless lots' ids on the residual `unknownBasis` row; required on every row, never null or absent. On a source row (kind is not the residual `unknownBasis` row) the existing `Portfolio.breakdownUnknownBasisPortion` subline — rendered where the portion is greater than `0` and the origin ids are non-empty — is a link to `/activity` carrying exactly that row's origin ids as repeated `ids` URL parameters in row order plus `basis=noRecordedBasis` (#633); the subline's copy and one-line rendering are unchanged, Home rows do not expand, and the landing is the filtered Activity list at the intersection of the two parameters (an origin id failing Activity's basis predicate does not land). The residual `unknownBasis` row and every `unknownSource` row render exactly as before, with no link. The rows still sum as below | derived (`composePortfolio`) |
| `unknownBasis` row label | `Portfolio.breakdownUnknownBasis`; one residual row for the open lots with no recorded basis and no stored source (`sourceId` null or stale), labelled `null` | static copy + derived |
| `unknownSource` row label, null group | `Portfolio.breakdownUnknownSource` | static copy |
| `unknownSource` row label, stale source | `Portfolio.breakdownRemovedSource` with the lot's remembered `sourceLabel` as `{label}`, rendering "`<label>` (removed source)"; the qualification never enters `label` | static copy + derived (event log) |
| Per-row sats | `PortfolioSourceBreakdown.sats`: the counted open lots at `max(head price point, latest applied lag instant)` — the walk advances at once to an applied exclusion's `checkedAt` or an explained correction's latest candidate receipt when either is newer than the head, ordinary events between the head and that instant included, historical value-series points unchanged and no synthetic point published (ADR-0116); for a source under an unexplained exclusion (ADR-0112), the exclusion's applied instant is the acquisition time of the source's oldest lots its FIFO draw consumes (ADR-0122), so the row reads at the observed figure with the excluded sats absent from every point from that acquisition onward while `checkedAt` remains the check date for dormancy and warnings and the final walk's head-to-check bound; its primary figure is then marked counted, not canonical | derived (`composePortfolio`: the open lots at that instant) |
| Per-row uncounted sats | `PortfolioSourceBreakdown.uncountedSats`: the difference excluded from this row's source under ADR-0112 (the unexplained warning's `sats`), named on the row beside the counted primary figure; `0` where no exclusion applied, on every row kind | derived (`composePortfolio` over the applied exclusions) |
| Per-row observed sats | `PortfolioSourceBreakdown.observedSats`: the stored reconciliation record's `currentSats` plus every open Stack's sats (ADR-0085 §3), derived at read and never stored (ADR-0046, ADR-0110); `null` when no record is stored for the row's source — absence, never zero — and `null` on the `unknownBasis`/`unknownSource` rows; a record observing zero sats carries `0` and renders (ADR-0043); sats only, with no observed fiat twin beside `valueMinor`, and shown for any stored record including a dormant one (ADR-0109 Decision 4 governs the correction, not the display) | derived (`composePortfolio` over the stored reconciliation records) |
| Per-row observed check date | `PortfolioSourceBreakdown.checkedAt`: the record's check instant, carried with `observedSats` — both present together, both `null` together — formatted beside the observed figure as its staleness label (ADR-0110) | derived (stored reconciliation record) |
| Per-row value | `PortfolioSourceBreakdown.valueMinor`, formatted fiat in the display currency | derived (`composePortfolio`: the row's sats at the display currency's head rate, every row kind, ADR-0107; ADR-0034's money rule stands) |
| Per-row currency | `PortfolioSourceBreakdown.currency`: the display preference, for every row kind — stored sources, the `unknownSource` rows and the residual `unknownBasis` row alike (ADR-0107 supersedes ADR-0106's per-source currency) | derived (`composePortfolio`) |
| Row order | source rows ascending by `sourceId`, then the `unknownSource` rows (the null group first, then stale ids ascending), then the residual `unknownBasis` row last | derived |
| Rows sum | `Σ PortfolioSourceBreakdown.sats` equals `DerivedPortfolioSnapshot.sats` (`holdingsSats`), and `Σ PortfolioSourceBreakdown.valueMinor` equals the Total value (`DerivedPortfolioSnapshot.totalValueMinor`, counted holdings at the head rate, ADR-0116), both asserted over the derivation (ADR-0107); the sums run over the counted lots, so an excluded row's counted sats are what sum; observed sats enter neither sum and no observed total is summed across sources (ADR-0112) | derived |

The breakdown is read at the same instant as the card's holdings: the head
price point (ADR-0034), advanced at once to the latest applied lag instant
when an applied correction or exclusion is newer than the head (ADR-0116) —
ordinary events between the head and that instant included, so no event the
walk has applied sits in a row and not in the headline, and historical
value-series points before the check are unchanged for explained corrections
while an unexplained exclusion's own applied instant is the acquisition time
of its drawn lots (ADR-0122). With no usable price point in the display currency the breakdown
is empty rather than a row with a fabricated or zeroed value, and the warnings
are still produced. Every row is struck at the display currency's head rate,
including the `unknownBasisValueMinor` portion, and the rows' `valueMinor`
sum to the headline value alongside the sats sum (ADR-0107 supersedes
ADR-0106).

### Portfolio warnings

| Element | Value | Source |
| --- | --- | --- |
| Title | `Portfolio.warningsTitle` | static copy |
| Mobile warnings disclosure row | rendered only below `md` while warnings exist: a collapsed-by-default one-line button labelled `Portfolio.warningsTitle` with `Portfolio.warningsSummary` carrying the pluralised warning count, its summary staying visible while collapsed and `aria-expanded`/`aria-controls` naming its region; expanding reveals the unchanged warning links, copy and targets. A ledger with no warnings renders no warnings row or card; from `md` up no row renders and the card is shown. | static copy + derived (viewport breakpoint) |
| `unknownBasis` warning | one aggregated row with `sourceId` and `label` null and `count` equal to the open lots whose `basisMinor` is `null`; absent when that number is zero | derived (`composePortfolio`) |
| `pendingOutflow` warning | one aggregated row with `sourceId` and `label` null and `count` equal to the events the lot walk reads as pending — a `pending` `selfTransferOut`, a `dismissed` one (a person's unlink, ADR-0089), plus a `paired` one whose counterpart is missing, excluding group members, `unpaired` outflows and `disposed` outflows (ADR-0091); absent when that number is zero | derived (`composePortfolio`) |
| `pendingDoubleCount` warning | one aggregated row with `sourceId` and `label` null, `id` `pending-double-count`, `checkedAt` null, `count` equal to the number of open unresolved inbound lots — open `basisMinor === null` lots whose `acquisitionEventId` names a `selfTransferIn` that is neither a transfer-group member nor validly paired reciprocally with a counterpart (ADR-0037, ADR-0135) — and `sats` equal to their summed `satsRemaining`, so partial consumption lowers `sats` and a fully consumed lot drops out of both; emitted only while an event remains in the `pendingOutflow` population beside those lots, absent when either side is empty, and clearing at read when pairing or grouping removes either side | derived (`composePortfolio`) |
| `backupAge` warning | produced from `getPreferences().lastBackupAt` and the local `events` store; described below | derived |
| `syncError` warning | one row per stored source whose `status` is `"error"`: `sourceId` the source's `id`, `label` its current `Source.label`, `count` null, `id` `sync-error-${source.id}`; absent for `active`, `syncing` and `disconnected`, for a source the store no longer holds, and for a store with no failing source | derived (`derivePortfolioSnapshot`) |
| `underivedSpend` warning | one aggregated row with `sourceId` and `label` null and `count` equal to the distinct spending transactions whose `deriveWalletSpendFigure` reading over stored chain-state rows is the `floor` shape (ADR-0040 rule order 3); a transaction whose rows two wallet copies hold counts once; absent when that number is zero, and absent when no chain-state row is stored, which is what a restore leaves | derived (`derivePortfolioSnapshot` over `deriveUnderivedSpends`) |
| `walletUnlinkedOutput` warning | one row per stored `active` wallet source with at least one undecided output: `sourceId` the source's `id`, `label` its current `Source.label`, `count` the undecided stored outputs — those whose `linkedEventId` is null and which are neither a spend's change (ADR-0036's election) nor unconfirmed (ADR-0027), plus those whose `linkedEventId` names an id neither a stored event nor a `deleted-events` tombstone holds, counted whatever their block fields say (ADR-0063) — `sats` their summed `valueSats`, `id` `wallet-unlinked-${source.id}`; absent for a source that is not `active`, for a wallet with nothing undecided, and for a stored output whose `linkedEventId` resolves to an event or to a `deleted-events` tombstone | derived (`derivePortfolioSnapshot` over `deriveWalletUnlinkedOutputs`, ADR-0077) |
| `walletShortWalk` warning | one aggregated row with `sourceId` and `label` null and `count` equal to the `active` wallet sources whose stored rows have not proven their 20-address gap on both chains, `sats` null and `id` `wallet-short-walk`; absent when every active wallet is proven, and absent for a store holding no active wallet | derived (`derivePortfolioSnapshot` over `deriveWalletShortWalks`, ADR-0084) |
| `estimatedBasisOutflow` warning | one row per stored `active` `wallet` source whose stored events hold both a `pending` `selfTransferOut` and an `unknownBasisAcquisition` whose `basisProvenance` is `"estimated"` under that same `sourceId` — the predicate `isAssertedReceipt`, which is also what withholds the unpaired verdict (ADR-0097); `sourceId` the source's `id`, `label` its current `Source.label`, `count` that source's slice of the `pendingOutflow` population — every id in the lot walk's `pendingOutflowEventIds` whose event carries that `sourceId`, so a `dismissed` outflow at the source counts and a group member, an `unpaired` outflow and a `disposed` outflow do not (ADR-0089, ADR-0091, ADR-0037) — `sats` null, `id` `estimatedBasisOutflow-${source.id}`; the trigger is the co-occurrence, so it is absent when the stored estimated receipt carries another `sourceId`, when the source holds no such receipt, when its only estimated event is not an `unknownBasisAcquisition`, when its `status` is not `active`, when its `kind` is not `wallet`, and when it holds no `pending` outflow — a `dismissed`, `unpaired` or `disposed` outflow alone does not trigger it | derived (`derivePortfolioSnapshot` over `composePortfolio`'s `pendingOutflowEventIds`, ADR-0099) |
| `statementLag` / `statementLagUnexplained` warnings | one row per stored exchange source (kind neither `wallet` nor `manual`) holding a reconciliation record whose difference `ledgerSats − (currentSats + Σ stacks[].sats)` is positive and whose record is not dormant (`derivePortfolioSnapshot` over `matchStatementLag`, ADR-0109/ADR-0111/ADR-0112): `sourceId` the source's `id`, `label` its current `Source.label`, `count` null, `checkedAt` the record's check date, `id` `statement-lag-${sourceId}`; explained (kind `statementLag`, matching run only against a latest non-null period end) carries `sats` the match's `explainedSats` and its virtual outflow corrects the figures, while unexplained (kind `statementLagUnexplained` — unmatched: two subsets explain, the gap exceeds the allowance, no candidate subset explains, candidates only before the period end, no period end at all, more than 24 candidate lots (the cap), or overlap-refused) carries `sats` the uncounted difference, applies at the acquisition time of the source's oldest lots its FIFO draw consumes (ADR-0122), and counts the source at its observed figure (ADR-0112) while `checkedAt` remains the warning's check date and final-walk bound; silent — no warning and no correction — when there is no record, a `wallet`/`manual` source, or a non-positive difference; a record dormant because `ledgerSats` no longer equals the log's current open-lot sats for that source warns under `statementLagStale` instead (next row, ADR-0116), applying no correction or exclusion and recomputing no difference | derived (`derivePortfolioSnapshot`, ADR-0111/ADR-0112/ADR-0116/ADR-0133) |
| `statementLagStale` warning | one row per stored exchange source (kind neither `wallet` nor `manual`) holding a reconciliation record whose stored difference `ledgerSats − (currentSats + Σ stacks[].sats)` is positive and whose log's current open-lot sats for the source no longer equal stored `ledgerSats` (ADR-0116, ADR-0133): `sourceId` the source's `id`, `label` its current `Source.label`, `count` null, `sats` null, `checkedAt` the record's check date, `id` `statement-lag-stale-${sourceId}`; produced web-side independently of a usable price point, so it still appears when the breakdown is empty; silent when the stored difference was never positive, for `wallet`/`manual` sources, for sources with no record, and when the current lots still equal `ledgerSats`; derived at read and clearing when a fresh check replaces the record, with nothing stored | derived (`derivePortfolioSnapshot`, ADR-0116/ADR-0133) |
| `statementLagUnreconciled` warning | one row per stored exchange source (kind neither `wallet` nor `manual`) with at least one statement record carrying a non-null `period.to`, no reconciliation record at all for that `sourceId`, and at least one open `basisMinor === null` wallet-source lot acquired strictly after that source's latest statement period end (ADR-0109, ADR-0133, ADR-0134): `sourceId` the source's `id`, `label` its current `Source.label`, `count` null, `sats` the summed `satsRemaining` of exactly those candidate lots, `checkedAt` null, `id` `statement-lag-unreconciled-${sourceId}`; speculative and non-correcting — changes no figure, correction, exclusion or record; absent for a `wallet`/`manual` source, for any source holding a reconciliation record, for a source with no statement period end, and when no open basis-less wallet lot was acquired after the latest period end; derived at read with nothing stored | derived (`derivePortfolioSnapshot`, ADR-0134) |
| Warning text | `Portfolio.warnings.<kind>` with `count` and `label`; a `backupAge` warning with `count: null` renders `Portfolio.warnings.backupAgeNever`; a `syncError` warning renders `Portfolio.warnings.syncError`, which takes `{label}` and no `count`; a `pendingDoubleCount` warning renders `Portfolio.warnings.pendingDoubleCount`, one ICU plural over `{count}` with `{sats}`, naming the double-count risk for the unresolved incoming transfer lots; an `underivedSpend` warning renders `Portfolio.warnings.underivedSpend`, one ICU plural over `{count}` that names the relation only — the transactions whose net figure could not be derived — and no cause or shape; a `walletUnlinkedOutput` warning renders `Portfolio.warnings.walletUnlinkedOutput`, one ICU plural over `{count}` with `{label}`, `{sats}` and `{lastSyncedAt}` — the source's own `Source.lastSyncedAt` formatted as a past instant — or `Portfolio.warnings.walletUnlinkedOutputNeverSynced` when that stamp is `null`, and neither copy names the chain-side set as complete; a `walletShortWalk` warning renders `Portfolio.warnings.walletShortWalk`, one ICU plural over `{count}` — "# wallet walked short of its gap" / "# wallets walked short of their gaps" — that points to Sources; an `estimatedBasisOutflow` warning renders `Portfolio.warnings.estimatedBasisOutflow`, one ICU plural over `{count}` with `{label}`, that names the stored estimated basis as the reason the pairing cannot be decided and offers the `disposed` declaration in Activity as a thing a person can do, without urging it, and names no withhold band, pair window, completed search or stored output; a `statementLag` warning renders `Portfolio.warnings.statementLag` with `{label}`, `{sats}` and `{checkedAt}` — the check date formatted through `Intl` via `@/lib`, never a raw epoch — stating the sats are assumed to be a statement-lagged movement, and a `statementLagUnexplained` warning renders `Portfolio.warnings.statementLagUnexplained` with `{label}`, `{sats}` (the uncounted difference) and `{checkedAt}` stating the sats are not counted in the totals until a statement or a fresh check explains them; a `statementLagStale` warning renders `Portfolio.warnings.statementLagStale` with `{label}` and `{checkedAt}` only — no `{sats}` or `{count}` figure and no claim the sats are not counted; a `statementLagUnreconciled` warning renders `Portfolio.warnings.statementLagUnreconciled` with `{label}` and `{sats}` only — no check date — describing the sats received after the latest statement as having no recorded reconciliation while the statement may lag and pointing to a check in Sources | static copy + derived |
| Warning target | `unknownBasis` → `/activity`, `pendingOutflow` → `/activity`, `pendingDoubleCount` → `/activity`, `backupAge` → `/settings`, `syncError` → `/sources`, `underivedSpend` → `/activity`, `walletUnlinkedOutput` → `/sources`, `walletShortWalk` → `/sources`, `estimatedBasisOutflow` → `/activity`, `statementLag` → `/sources`, `statementLagUnexplained` → `/sources`, `statementLagStale` → `/sources`, `statementLagUnreconciled` → `/sources`; one link per warning | derived (`PortfolioWarning.kind`) |

The `backupAge` warning is produced web-side, not by `apps/api`. Home derives it
from `getPreferences().lastBackupAt` plus the local `events` store, so it
describes the backup the user actually made. It renders at three days or older
(`BACKUP_AGE_WARNING_DAYS` in `settings/_lib/settings.ts`), renders the distinct
`backupAgeNever` copy when `lastBackupAt` is `null`, and renders neither while
the ledger holds no event. The label is `null` and the id is `backup-age`; it
reaches `/settings` through the kind → target map. `apps/api` no longer emits
`backupAge` and the MSW factory no longer fabricates one.

A `pendingOutflow` row counts a movement that is still the user's. A `pending`
`selfTransferOut` is provisional in ADR-0033's sense: its sats stay in the
holdings, its lot stays open against the source it left, nothing is consumed —
the fee included — and nothing realises, so the copy's "still counted as yours"
reports the engine's own state rather than a hope. A `dismissed` outflow is
counted exactly as a `pending` one is: a person unlinked the pair, which is a
claim about the pairing and not a disposal, so its lot stays open too (ADR-0089).
An `unpaired` outflow is a
disposal that realises (ADR-0007), and a completed search that finds no match is
what writes that status — but only when no unclaimed receipt sits inside its
withhold band, `[outflow.occurredAt, outflow.occurredAt + withholdWindowMs]`, a
whole multiple of the pair window, so a `pending` `selfTransferIn` with a null
link or a re-decidable `unknownBasisAcquisition` there leaves the outflow
`pending` (ADR-0032, ADR-0042, ADR-0090). A stored `unknownBasisAcquisition`
whose `basisProvenance` is `"estimated"` holds it open anywhere its own confirmed
output is still stored and structurally candidate — not spent by the outflow's
own transaction and not the outflow's own net-shape change output — past the
pair band and outside the tolerance, because the receipt still holds the same
coins (ADR-0097). A `disposed` outflow is the
case where the person says the sats are not theirs: the walk consumes it exactly
as it consumes an `unpaired` one, so it leaves the holdings and this warning's
population, while the realisation carries no recorded proceeds and no gain
(ADR-0091). `docs/design/field-lists/activity.md`
records the same reading from the row that shows the badge.

The `estimatedBasisOutflow` row explains that state on Home without changing it.
Its trigger and its figure are two populations: the row is rendered only while
the source holds a `pending` `selfTransferOut` beside a stored `estimated`
receipt, but its `count` is the source's whole `pendingOutflow` slice, which
also counts a `dismissed` outflow and a broken-pair `paired` one. The copy names
the stored estimated basis as the reason the pairing cannot be decided and
points at Activity's `disposed` declaration (ADR-0091); it does not urge the
declaration, and it names no band, window, completed search or stored output,
because the co-occurrence keeps none of those true every time the row renders.
The report fires without matching a particular outflow to the receipt, which is
why the target is the plain `/activity` rather than one entry's sheet (ADR-0099).

An `underivedSpend` row counts transactions whose `sats` is ADR-0040's floor
rather than a derived figure. Home reads it from the stored chain-state rows the
same derivation the wallet pass uses (`deriveUnderivedSpends`), so the count is a
reading of the rows and not of a write: a statement import reports it exactly as
a scan does, and a transaction the pass wrote nothing for still counts. One
entry is one spending transaction, whatever number of wallet copies hold its
rows. The copy names the relation only — a person reads how many transactions
could not be derived, never which of the two stories produced the floor, because
the rows carry neither: a co-spend another party funded and a `spent` side the
walk never completed store the same rows and derive the same two sums
(ADR-0040 §"The shape is an identity over the rows in hand", ADR-0052). The row
links to `/activity`; the sums themselves reach the unit suite, not the screen
(#358).

A card renders only while the log holds an event. The breakdown and the two lot
warnings are produced by `composePortfolio` from the same open lots the card's
holdings read (ADR-0041), so the rows and the headline cannot name different lot
states. The `syncError` warning is produced web-side instead: `derivePortfolioSnapshot`
appends one row per stored source whose `status` is `"error"`, carrying the
source's `id` and current `label`, and it reaches `/sources`, where the row shows
the status badge and the failure code in `Source.lastError`. A `wallet` row also
offers the **sync now** control, which retries the scan and clears the warning,
and nothing in the running app writes `"error"` on a source of any other kind.
A `strike`, `coinbase` or `manual` row a restored backup carries in `error`
shows the badge and the code, and removal is what stops its warning in the
ordinary case: removal is refused while the source owns events and a restore
brings its events with it, so the remedy is to reach a zero count — Activity's
per-entry delete or reassign action (ADR-0057) — after which the Sources dialog
offers its confirm, the source row goes and the warning with it (ADR-0023 §D3,
R2; ADR-0044).

### Price card

| Element | Value | Source |
| --- | --- | --- |
| Title | `Price.title` | static copy |
| Spot price | `headPrice(usablePrices(series.points)).price`, formatted fiat as a major unit, rendered only when `series.spotTimestamp` equals that head's timestamp; `Price.unavailable` when the head is not the spot or there is no usable price point | cached + fetched + derived |
| Spot freshness line | `Price.freshness` with the head's `timestamp` formatted (`dateStyle: "medium"`, `timeStyle: "short"`) and `referenceTime(series, now).ageMs` formatted as a past age by the same unit convention the portfolio card's freshness line uses; rendered only beside a spot figure, never beside `Price.unavailable` | cached + derived |
| Range change | `buildRangeView(series, range, referenceTime(series, now).timestamp).change.percent`, shown as a multiple for `ALL` | derived |
| Change label | `Price.change` | static copy |
| Change insufficient-data label | `Price.insufficientData` | static copy |
| Error message | `Price.error`, or `Price.offline` when offline; reached only when the price cache holds no series and the request failed | static copy + derived |
| Retry button | `Price.retry` | static copy |
| Price chart | same shape as the value chart, keyed `price` | derived |

## What the screen consumes, and what settled it

These shapes are no longer guesses owned by a closed ticket. Each row names what
the screen reads and the decision that fixed the shape.

| Shape | What the screen reads from it | Settled by |
| --- | --- | --- |
| `DerivedPortfolioSnapshot` (`apps/web/src/lib/portfolio-snapshot.ts`: `currency`, `sats`, `totalValueMinor`, `costBasisMinor`, `points`, `reference`, `gain`, `realised`, `coverage`, `comparability`, `breakdown`, `warnings`) | The card's inputs — `totalValueMinor` is the Total value, counted holdings struck at the head rate and `null` exactly when no usable point is read (ADR-0116) — the breakdown's rows and the warning list. It is derived in the browser from the event log, the stored sources, the transfer groups, the stored chain-state rows and the injected price series — never fetched as a response, and no element reads `PortfolioSnapshot` itself. `reference` is ADR-0034's head point: its timestamp and its age at the derivation, `null` when the series has no usable head or the log is empty. Since ADR-0107 the figures are struck in the display preference with recorded bases converted at acquisition-date rates; a lot with no usable rate falls into unknown coverage. The comparability member is a shape the later epic tickets revisit — no element reads it as a withholding verdict. | ADR-0034 (the valuation, the gain, the coverage and the reference), ADR-0041 (the breakdown and the lot warnings), ADR-0044 (the per-source `syncError` warning), ADR-0052 (the `underivedSpend` warning), ADR-0088 (the realised rows), ADR-0097 (the cost reading and the no-proceeds rows) and ADR-0107 (display-currency conversion) |
| `PortfolioValuePoint`, `PortfolioValueSeries` | The card and the chart consume the same series; the head point is the value the change is measured from at the reference time and the chart's last point — the total value is `totalValueMinor` instead whenever an applied lag instant is newer than the head (ADR-0116). | The core contract, read at ADR-0034's reference time |
| `PortfolioSourceBreakdown` (`sourceId`, `label`, `kind`, `currency`, `sats`, `valueMinor`, `unknownBasisSats`, `unknownBasisValueMinor`, `unknownBasisOriginEventIds`, `uncountedSats`, `observedSats`, `checkedAt`) | The breakdown groups by source kind and needs a label plus the two unknown buckets; each row also carries its currency — the display preference for every kind — its basis-less portion in sats and at the display currency's head rate with the portion's origin entry ids (required, `[]` where the portion is `0`), the sats excluded from its source under ADR-0112 (`0` where none applied), and the observed sats with their check date when a reconciliation record is stored for the row's source (the null pair otherwise). | ADR-0041, ADR-0102, ADR-0106, ADR-0107, ADR-0110, ADR-0112 |
| `PortfolioWarning` (`id`, `kind`, `sourceId`, `label`, `count`, `sats`, `checkedAt`) | Thirteen warnings rendered as links, each to the screen that owns the failure it names. `sats` is the summed remaining sats of the open unresolved inbound lots for `pendingDoubleCount`, the figure at stake for `walletUnlinkedOutput`, the summed remaining sats of the candidate wallet lots for `statementLagUnreconciled`, the explained sats for an explained `statementLag` warning, the uncounted difference for a `statementLagUnexplained` warning (ADR-0112) and `null` for every other kind, `statementLagStale` included (ADR-0116); `checkedAt` is required and nullable — the reconciliation record's check date on every record-backed statement-lag warning, `statementLagStale` included, and `null` on every other kind, `pendingDoubleCount` and `statementLagUnreconciled` included. | ADR-0041, ADR-0044, ADR-0052, ADR-0077, ADR-0084, ADR-0099, ADR-0111, ADR-0112, ADR-0116, ADR-0135, plus the web-side `backupAge` producer in `use-backup-warnings.ts` |
| `PORTFOLIO_BUCKET_KINDS` = `SOURCE_KINDS` + `unknownBasis` + `unknownSource` | The breakdown's buckets are the source kinds plus the residual bucket for sourceless lots with no recorded basis and a bucket for basis-known lots no stored source claims; the enum itself is unchanged by ADR-0102. | ADR-0041, ADR-0102 |
| `buildPortfolioRangeView`, `buildRangeView`, `downsampleValuePointsLttb`, `downsamplePricePointsLttb` | Pure selectors the screen calls; the range change and the chart must agree on endpoints. | The range selectors in `packages/core`, with the right edge at ADR-0034's head |

## The figures that must not be confused

The card renders **unrealised gain** (value minus basis), **range change**
(`value(T) - value(T - window)`) and **realised P&L** (a disposal's recorded
proceeds minus the basis its drawn lots carried) in separate boxes with separate
labels. #32 requires the first two and the screen satisfies it. The unrealised
gain is value minus converted basis in the display currency, shown with its BTC
component and FX impact as separate figures summing to the total exactly. The
realised element is the figure ADR-0088 defines, converted as ADR-0107 states:
it sums the disposals whose proceeds are recorded — proceeds at the disposal
date's rate, each drawn lot's basis at its acquisition-date rate — with no
currency withholding, and falls back to the cost reading ADR-0097 states — the
summed converted `basisMinor` of the rows that record no proceeds, with their
summed `unbackedSats` beside it — when no row records proceeds.
`Portfolio.notComputed` remains only while the log holds neither class. It is
never a zero standing in for an absent figure, and a fee or an unpaired outflow
realises a row that carries a cost, never a gain. Every converted figure is a
display valuation, not tax-grade, and is labelled as such.

## Readings this screen records

The design left four questions implicit for the portfolio card. These are the
readings that make the ticket's requirements agree, and the code obeys them:

- **The coverage block renders only the surviving unknown line.**
  The block renders only while `unknownSats > 0`, containing only
  `Portfolio.coverageUnknown`. A lot whose basis is unknown and has no usable
  price point has no estimate, yet its sats are uncovered, so the block names
  them rather than counting them as zero (ADR-0034). The estimated total and
  per-source estimated lines that stood under the price are removed (#634);
  the Known and Estimated figures and the not-tax-grade warning stay under
  Cost basis — always visible from `md` up and inside the mobile Cost basis &
  P&L disclosure below `md` — with the definitions of known and estimated
  behind an affordance on each label that opens by hover, keyboard focus or
  tap as a tooltip overlay, with no in-flow row.
  The card no longer appends the statement-pending caption to any line.
- **The coverage block is decided by coverage, never by the gain.** Its
  presence is decided by `DerivedPortfolioSnapshot.coverage` and never by
  `gain`. Since ADR-0107 there is no withheld gain for it to survive: a lot with
  no usable FX rate at or before its acquisition date falls into the unknown
  population, and its sats are named there rather than withholding the whole
  reading.
- **There is no not-comparable message.** `Portfolio.notComparable` renders
  nothing: the log-wide verdict ADR-0034 stated is retired for display, and a
  mixed-currency log reports its gain converted. The recorded currency codes
  remain on the events themselves (Activity), where a converted lot's detail
  names the recorded amount and currency beside the rate used.
- **The realised element reads recorded proceeds first and cost second.** It
  sums the `gainMinor` of `DerivedPortfolioSnapshot.realised`'s rows whose
  `proceedsMinor` is non-null, each converted at its own dates — proceeds at
  the disposal event's rate, each drawn lot's basis at its acquisition-date
  rate — and a row whose drawn lots are denominated in another currency
  contributes its converted figure rather than withholding (ADR-0107
  supersedes ADR-0088's verdict). A no-proceeds row — a fee, an unpaired
  outflow or a `disposed` outflow — neither adds to that figure nor withholds
  it; when no row records proceeds, the element reads the cost those rows
  carry instead: their summed converted `basisMinor` under
  `Portfolio.realisedCost`, and their summed `unbackedSats` under
  `Portfolio.realisedUnbacked` while it is greater than zero — never withheld
  for drawing lots in another currency. A no-proceeds row whose every lot is
  unknown has no basis to convert and stays the coverage block's (ADR-0097).

## Former unknowns, and where each is decided

The first pass of this field list carried five. Each is now either closed by the
decision that answered it, or paired with the issue that owns what remains open;
none is left asking its question.

- **Two value scales in one contract.** Closed by ADR-0034's one money rule: a
  `PriceSeries` carries a float in major units, quantised once at the series'
  edge to an integer minor-unit rate (`Math.round(price × 10 ** minorUnit)`), and
  `PortfolioValuePoint.valueMinor` is floored in `BigInt`
  (`floor(sats × rateMinor / 100_000_000)`). The card's `scale: "minor"` and
  `scale: "major"` are that rule — a price is asked for in major units and a
  value is read in minor units — and not a standing ambiguity. `Math.round`
  applies to the rate and never to an amount.
- **Is `points.at(-1)` always "now"?** Closed by ADR-0034's reference time: the
  right edge of every window is the head — the last **usable** price point — and
  never the caller's clock. `referenceTime(prices, now)` reports the head's
  `timestamp` and `ageMs = max(0, now − head)`, so a lagging series is shown as
  lagging and a head dated in the future reports an age of zero. `valueSeries`
  reports the same head as `referenceTimestamp`, the value series is read at it,
  and `composePortfolio` composes the breakdown at it — advanced at once to the latest
  applied lag instant when one is newer than the head (ADR-0116), with an
  unexplained exclusion's `checkedAt` serving as that bound while its applied
  instant is its drawn lots' acquisition time (ADR-0122) — so the card, its rows and
  the warning populations name one time.
- **The snapshot's `currency` and `PriceSeries.currency` are rendered.**
  Superseded for display by
  [ADR-0107](../adr/0107-home-is-valued-in-the-display-currency.md): the card
  reads `snapshot.currency`, which is the display preference, and that series
  is requested for the preference; breakdown rows of every kind read their
  `currency` as the display preference, struck at that currency's head rate.
  A log recorded entirely in another currency is converted lot by lot at
  acquisition-date rates, not valued in its own currency, and a mixed log is
  no longer refused. The comparability verdict no longer withholds the gain,
  the estimated-basis figure still reports in the Known/Estimated split,
  `Portfolio.notComparable` and
  `Portfolio.currencyCaption` render nothing, and a lot with no usable rate
  at or before its date falls into unknown coverage.
- **No "last updated" time — closed by #285.** ADR-0034 reports the reference
  time's age (`referenceTime(prices, now).ageMs`), and `valueSeries` reports the
  same head as `referenceTimestamp`. `DerivedPortfolioSnapshot` now carries that
  pair as `reference`, and `PortfolioCard` renders one freshness line from it
  naming the head's time and its age. The card builds its range view from
  `reference.timestamp` and passes no clock, so the
  `head?.timestamp ?? Date.now()` read ADR-0034 forbids is gone.
- **`PortfolioWarning.sourceId` is not rendered.** Kept, and decided by
  ADR-0041 and ADR-0044: the link is chosen by `kind` through `WARNING_TARGETS`
  and the field stays declared in `portfolioWarningSchema`. The lot and pending
  warnings, the web-side `backupAge` warning and the `underivedSpend` warning write it
  `null`; a `syncError` warning writes the stored source's `id`, and its non-null
  `Source.label`, which `Portfolio.warnings.syncError` renders as `{label}`, so
  the row names the source that failed. A `walletUnlinkedOutput` warning writes
  the stored source's `id`, which the component resolves against the sources it
  is handed to format that source's own `Source.lastSyncedAt` into the copy, and
  its current `label`, which the copy renders (ADR-0077). Nothing removes it.

## Removal candidates — fields no element renders

- `PortfolioValuePoint` and `PricePoint` are consumed only through their
  `points` arrays; no element reads a point other than the head and the chart.

`PortfolioSourceBreakdown.sourceId` is no longer a removal candidate: it keys the
row, groups the lots and decides the removed-source qualification (ADR-0041).

`PortfolioWarning.sourceId` is no longer one either: ADR-0041, ADR-0044 and
ADR-0077 keep it in `portfolioWarningSchema`, the link is chosen by `kind`, and
the warnings that carry a subject — the per-source `syncError` and
`walletUnlinkedOutput` rows — write it with the source's `id` and a non-null
`label`; `walletUnlinkedOutput` resolves it to the source's own stamp in the
copy.
