# Field list — Home

Per-screen field list for `apps/web/src/app/(app)` (the Home dashboard),
required by #42 and consumed by #43 ("Consolidate the API contract and field
list").

Value sources use #34's vocabulary: **event log**, **derived**, **fetched**,
**cached**, **user input**. Fixed text is **static copy**.

## Scope of this pass

#42 builds the screen against MSW handlers. `usePriceSeries` fetches its typed
response; `usePortfolio` derives its snapshot from the local event log and the
price relay with the accounting engine in `packages/core` (ADR-0034), so the
contract here is the price series, the event log and the two inputs.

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
| Per-row label | `PortfolioSourceBreakdown.label`, or `Portfolio.breakdownUnknownBasis` when `kind === "unknown"` | fetched + derived |
| Per-row sats | `PortfolioSourceBreakdown.sats` | fetched |
| Per-row value | `PortfolioSourceBreakdown.valueMinor`, formatted fiat | fetched |

### Portfolio warnings

| Element | Value | Source |
| --- | --- | --- |
| Title | `Portfolio.warningsTitle` | static copy |
| Warning text | `Portfolio.warnings.<kind>` with `count` and `label`; a `backupAge` warning with `count: null` renders `Portfolio.warnings.backupAgeNever` | static copy + fetched + derived |
| Warning target | `unknownBasis` → `/activity`, `backupAge` → `/settings`, `syncError` → `/sources` | derived (`PortfolioWarning.kind`) |

The `backupAge` warning is produced web-side, not by `apps/api`. Home derives it
from `getPreferences().lastBackupAt` plus the local `events` store, so it
describes the backup the user actually made. It renders at three days or older
(`BACKUP_AGE_WARNING_DAYS` in `settings/_lib/settings.ts`), renders the distinct
`backupAgeNever` copy when `lastBackupAt` is `null`, and renders neither while
the ledger holds no event. The label is `null` and the id is `backup-age`; both
warnings reach `/settings` through the existing kind → target map. `apps/api` no
longer emits `backupAge` and the MSW factory no longer fabricates one.

A card renders only while the log holds an event. The derived snapshot carries
`breakdown: []` and `warnings: []` until #230 produces them, so the breakdown and
warning tables above describe the shapes those producers will fill; the backup
warning is the only one Home produces today.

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
| `PortfolioSourceBreakdown` (`sourceId`, `label`, `kind`, `sats`, `valueMinor`) | The breakdown groups by source kind and needs a label and an "unknown basis" bucket. | **Guess**, #32/#30. |
| `PortfolioWarning` (`id`, `kind`, `sourceId`, `label`, `count`) | Three warnings with three different targets rendered as links. | **Guess**, #31/#32/#33. |
| `PORTFOLIO_BUCKET_KINDS` = `SOURCE_KINDS` + `unknown` | The breakdown's buckets are the source kinds plus an unknown-basis bucket. | Derived from #30's `SourceKind`; safe. |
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
- **Breakdown totals vs `PortfolioSnapshot.sats`.** Nothing asserts the
  breakdown sums to the headline sats. #32 owns that invariant.
- **Warnings have a producer for `backupAge` only.** `backupAge` is produced on
  this screen from the preferences store and the local ledger (#100);
  `syncError` is #33 and `unknownBasis` is #32. The shape is designed and the
  other two are still rendered from the response.
- **No "last updated" time.** The card shows a value with no freshness signal,
  which conflicts with #31's requirement to surface backup staleness and with a
  cached price series.
- **`PortfolioWarning.sourceId` is not rendered.** The target is chosen by
  `kind`; `label` identifies the source. Kept for the epic that produces the
  warning, or removed.

## Removal candidates — fields no element renders

- `PortfolioSnapshot.currency` — not rendered (the preference prop is used).
- `PriceSeries.currency` — not rendered.
- `PortfolioSourceBreakdown.sourceId` — used only as a React key, never shown.
- `PortfolioWarning.sourceId` — not rendered; see above.
- `PortfolioValuePoint` and `PricePoint` are consumed only through their
  `points` arrays; no element reads a point other than the head and the chart.
