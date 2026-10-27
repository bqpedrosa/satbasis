# Field list — Home

Per-screen field list for `apps/web/src/app/(app)` (the Home dashboard),
required by #42 and consumed by #43 ("Consolidate the API contract and field
list").

Value sources use #34's vocabulary: **event log**, **derived**, **fetched**,
**cached**, **user input**. Fixed text is **static copy**.

## Scope of this pass

#42 builds the screen against MSW handlers. `usePriceSeries` fetches its typed
response; `usePortfolio` derives its snapshot from the local event log, the
stored sources and the price relay with the accounting engine in
`packages/core` (ADR-0034, ADR-0041), so the contract here is the price series,
the event log and the sources store, plus the range and currency inputs.

`range` is a URL parameter shared with the rest of the app; `currency` is a user
preference read from local storage.

## Screen

| Element | Value | Source |
| --- | --- | --- |
| Page title | `Shell.nav.home` | static copy |
| Range selector: options | `RANGE_OPTIONS` (`1D`, `1W`, `1M`, `1Y`, `ALL`) | static list (`packages/core`) |
| Range selector: value | `range` URL parameter, default `DEFAULT_RANGE` | user input |
| Range selector: aria label | `Range.label` | static copy |
| Range selector: option labels | `Range.options.*` | static copy |

### Portfolio section

| Element | Value | Source |
| --- | --- | --- |
| Loading state | skeleton | static copy |
| Error message | `Portfolio.error`, or `Portfolio.offline` when offline | static copy + derived (`navigator.onLine`) |
| Retry button | `Portfolio.retry` | static copy |
| Empty title | `Portfolio.emptyTitle` | static copy |
| Empty description | `Portfolio.emptyDescription` | static copy |
| Empty "add source" link | `Portfolio.addSource`, target `/sources` | static copy |

### Portfolio card

| Element | Value | Source |
| --- | --- | --- |
| Title | `Portfolio.title` | static copy |
| Total value | `DerivedPortfolioSnapshot.points.at(-1).valueMinor`, formatted fiat; `Portfolio.unavailable` when there is no usable price point | derived (`valueSeries`) |
| Holdings (BTC and sats) | `DerivedPortfolioSnapshot.sats`; `Portfolio.unavailable` when the engine reports none | derived (`valueSeries`) |
| Cost basis | `DerivedPortfolioSnapshot.costBasisMinor`, the gain figure's own basis; `Portfolio.unavailable` when the gain is withheld | derived (`unrealisedGain`) |
| Unrealised gain: absolute | `DerivedPortfolioSnapshot.gain.gainMinor`; `Portfolio.unavailable` when the gain is withheld | derived (`unrealisedGain`) |
| Unrealised gain: percent | `DerivedPortfolioSnapshot.gain.percent`; omitted with the gain | derived (`unrealisedGain`) |
| Unrealised gain: direction icon | sign of `gain.gainMinor`; omitted with the gain | derived |
| Estimated-basis caption | `Portfolio.coverageEstimated` with `DerivedPortfolioSnapshot.coverage.estimatedBasisMinor` formatted fiat in the display currency at minor scale and `coverage.estimatedSats` formatted sats; renders only while the whole basis is not known — `estimatedBasisMinor > 0`, `estimatedSats > 0` or `coverage.unknownSats > 0` | derived (`unrealisedGain` → `resolveEstimatedBasis`) |
| Unknown-basis caption | `Portfolio.coverageUnknown` with `DerivedPortfolioSnapshot.coverage.unknownSats`, formatted sats; renders only while `unknownSats > 0` | derived (`unrealisedGain` → `resolveEstimatedBasis`) |
| Not-comparable message | `Portfolio.notComparable` with `comparability.currenciesPresent`, rendered in the gain box in place of a gain figure when `comparability.kind === "notComparable"` | derived (`unrealisedGain` → `Comparability`) |
| "Not computed" caption | `Portfolio.notComputed`; reserved for the realised-P&L element, which is out of scope, so this card renders it nowhere | static copy |
| Range change: absolute | `buildPortfolioRangeView(snapshot, range, headTimestamp).change.absolute` | derived |
| Range change: percent | `…change.percent` | derived |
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
| Source row label | the stored `Source.label` of the source the row groups; the store wins over the lot's remembered `sourceLabel` | derived (event log + sources store) |
| Source row kind | the stored `Source.kind`; one row per stored source holding open sats with a recorded basis | derived (event log + sources store) |
| `unknownBasis` row label | `Portfolio.breakdownUnknownBasis`; one row for every open lot with no recorded basis, whatever its source | static copy + derived |
| `unknownSource` row label, null group | `Portfolio.breakdownUnknownSource` | static copy |
| `unknownSource` row label, stale source | `Portfolio.breakdownRemovedSource` with the lot's remembered `sourceLabel` as `{label}`, rendering "`<label>` (removed source)"; the qualification never enters `label` | static copy + derived (event log) |
| Per-row sats | `PortfolioSourceBreakdown.sats` | derived (`composePortfolio`: the open lots at the head price point) |
| Per-row value | `PortfolioSourceBreakdown.valueMinor`, formatted fiat | derived (`composePortfolio`: the row's sats at the head rate, ADR-0034) |
| Row order | source rows ascending by `sourceId`, then the `unknownSource` rows (the null group first, then stale ids ascending), then the `unknownBasis` row | derived |
| Rows sum | `Σ PortfolioSourceBreakdown.sats` equals `PortfolioSnapshot.sats`, asserted over the derivation | derived |

The breakdown is read at the same reference time as the card's holdings — the
head price point, ADR-0034 — so no event after the head sits in a row and not in
the headline. With no usable price point the breakdown is empty rather than a
row with a fabricated or zeroed value, and the warnings are still produced.

### Portfolio warnings

| Element | Value | Source |
| --- | --- | --- |
| Title | `Portfolio.warningsTitle` | static copy |
| `unknownBasis` warning | one aggregated row with `sourceId` and `label` null and `count` equal to the open lots whose `basisMinor` is `null`; absent when that number is zero | derived (`composePortfolio`) |
| `pendingOutflow` warning | one aggregated row with `sourceId` and `label` null and `count` equal to the events the lot walk reads as pending — a `pending` `selfTransferOut`, plus a `paired` one whose counterpart is missing, excluding group members and `unpaired` outflows; absent when that number is zero | derived (`composePortfolio`) |
| `backupAge` warning | produced from `getPreferences().lastBackupAt` and the local `events` store; described below | derived |
| Warning text | `Portfolio.warnings.<kind>` with `count` and `label`; a `backupAge` warning with `count: null` renders `Portfolio.warnings.backupAgeNever` | static copy + derived |
| Warning target | `unknownBasis` → `/activity`, `pendingOutflow` → `/activity`, `backupAge` → `/settings`; one link per warning | derived (`PortfolioWarning.kind`) |

The `backupAge` warning is produced web-side, not by `apps/api`. Home derives it
from `getPreferences().lastBackupAt` plus the local `events` store, so it
describes the backup the user actually made. It renders at three days or older
(`BACKUP_AGE_WARNING_DAYS` in `settings/_lib/settings.ts`), renders the distinct
`backupAgeNever` copy when `lastBackupAt` is `null`, and renders neither while
the ledger holds no event. The label is `null` and the id is `backup-age`; it
reaches `/settings` through the kind → target map. `apps/api` no longer emits
`backupAge` and the MSW factory no longer fabricates one.

A card renders only while the log holds an event. The breakdown and the two
contract warnings are produced by `composePortfolio` from the same open lots the
card's holdings read (ADR-0041), so the rows and the headline cannot name
different lot states. `syncError` had no producer in `apps/web` and left
`PORTFOLIO_WARNING_KINDS` with ADR-0041; it returns with its producer in #271.

### Price card

| Element | Value | Source |
| --- | --- | --- |
| Title | `Price.title` | static copy |
| Spot price | `PriceSeries.points.at(-1).price`, formatted fiat as a major unit; `Price.unavailable` when null | fetched + derived |
| Range change | `buildRangeView(series, range, headTimestamp).change.percent`, shown as a multiple for `ALL` | derived |
| Change label | `Price.change` | static copy |
| Change insufficient-data label | `Price.insufficientData` | static copy |
| Error message | `Price.error`, or `Price.offline` when offline | static copy + derived |
| Retry button | `Price.retry` | static copy |
| Price chart | same shape as the value chart, keyed `price` | derived |

## Contract additions this screen forced

| Addition | Why | Confidence |
| --- | --- | --- |
| `PortfolioSnapshot` (`currency`, `sats`, `costBasisMinor`, `points`, `breakdown`, `warnings`) | One response drives the card, the breakdown and the warnings. `sats` and `costBasisMinor` are top-line figures that cannot be recomputed in the component without the whole engine. | Shape is a **guess**; #32 owns the accounting output and must confirm the field set. |
| `PortfolioValuePoint`, `PortfolioValueSeries` | The card and the chart consume the same series; the head point is both the total value and the value the change is measured from. | **Guess**, as above. |
| `PortfolioSourceBreakdown` (`sourceId`, `label`, `kind`, `sats`, `valueMinor`) | The breakdown groups by source kind and needs a label plus the two unknown buckets. | **Guess**, #32/#30. |
| `PortfolioWarning` (`id`, `kind`, `sourceId`, `label`, `count`) | Three warnings rendered as links, each to the screen that resolves it. | **Guess**, #31/#32/#33. |
| `PORTFOLIO_BUCKET_KINDS` = `SOURCE_KINDS` + `unknownBasis` + `unknownSource` | The breakdown's buckets are the source kinds plus a bucket for lots with no recorded basis and a bucket for lots no stored source claims (ADR-0041). | Derived from #30's `SourceKind`; safe. |
| `buildPortfolioRangeView`, `buildRangeView`, `downsample*Lttb` | Pure selectors the screen calls; the range change and the chart must agree on endpoints. | Design decision, #32. |

## Two figures that must not be confused

The card renders **unrealised gain** (value minus basis) and **range change**
(`value(T) - value(T - window)`) in separate boxes with separate labels. #32
requires this and the screen satisfies it. `notComputed` is not shown under
either: it describes realised P&L, which no element on this screen computes, and
it is reserved for the element that will own it.

## Readings this screen records

The design left three questions implicit for the portfolio card. These are the
readings that make the ticket's requirements agree, and the code obeys them:

- **The coverage caption spans the unknown population, not only the estimate.**
  "Coverage is non-zero" means the whole basis is not known: `estimatedSats >
  0`, `estimatedBasisMinor > 0` or `unknownSats > 0`. A lot whose basis is
  unknown and has no usable price point has no estimate, yet its sats are
  uncovered, so the caption names them with `Portfolio.coverageUnknown` rather
  than counting them as zero (ADR-0034).
- **The coverage caption survives a withheld gain.** Its presence is decided by
  `DerivedPortfolioSnapshot.coverage` and never by `gain`: ADR-0034 withholds the
  gain and "the estimated-basis total" on a `notComparable` verdict, while "the
  coverage pair still report".
- **The not-comparable message names the recorded currency codes.** It renders
  every string in `comparability.currenciesPresent` — the `settlementCurrency`
  values the ledger records — joined through `formatList` in `@/lib`. It names
  no localised currency and not the display currency, which every fiat figure on
  the card already uses.

## Unknowns

- **Two value scales in one contract.** `PortfolioValuePoint.valueMinor` is a
  minor unit (cents) while `PricePoint.price` is a major unit (euros). The card
  passes `scale: "minor"` and `scale: "major"` accordingly. Two numeric scales
  for "a fiat value" is a standing source of bugs; #32 should state the rule
  explicitly or unify them.
- **Is `points.at(-1)` always "now"?** The card treats the last point as the
  current value, and uses its timestamp as the change window's right edge. A
  series that lags the clock silently reports a stale value. #32 should define
  the convention.
- **The snapshot's `currency` and `PriceSeries.currency` are not rendered.**
  The components use the `currency` prop from preferences instead. The derived
  snapshot is struck in the price series' currency, and the series is requested
  for the preference currency, so the two agree by construction and the
  mismatch is gone.
- **No "last updated" time.** The card shows a value with no freshness signal,
  which conflicts with #31's requirement to surface backup staleness and with a
  cached price series.
- **`PortfolioWarning.sourceId` is not rendered.** The target is chosen by
  `kind`; `label` identifies the source. Kept for the epic that produces the
  warning, or removed.

## Removal candidates — fields no element renders

- `PortfolioSnapshot.currency` — not rendered (the preference prop is used).
- `PriceSeries.currency` — not rendered.
- `PortfolioWarning.sourceId` — not rendered; see above.
- `PortfolioValuePoint` and `PricePoint` are consumed only through their
  `points` arrays; no element reads a point other than the head and the chart.

`PortfolioSourceBreakdown.sourceId` is no longer a removal candidate: it keys the
row, groups the lots and decides the removed-source qualification (ADR-0041).
