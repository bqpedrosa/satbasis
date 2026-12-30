# App

The top-level design target for the four surfaces of `apps/web` under browser
target `web`: Home (`/`), Activity (`/activity`), Sources (`/sources`) and
Settings (`/settings`). Rendered-state and geometry claims in this page are
proved by the project's `integration` gate; no committed reference images
exist, so the target is stated in observable terms rather than screenshots.
Guidance ids named under each surface are reading references only, never
criteria. Vocabulary follows [`glossary.md`](glossary.md), the shared frame is
owned by [`shell.md`](shell.md), and the per-screen field lists under
[`field-lists/`](field-lists/) remain the element-level authority.

## Shared shell

All four screens render inside the shell defined in
[`docs/design/shell.md`](shell.md), and that page owns the geometry and
layering details:

- The shared `PageHeader` band is the sole top pinned chrome on every screen,
  pinned at the viewport top with the title and optional description kept
  together and no bottom hairline. Below `md` the shell also renders a
  persistent bottom navigation bar with the four destinations; the page header
  and the bottom bar are opaque `bg-background`, and the bar carries the top
  hairline. From `md` up the bottom bar is absent and the desktop sidebar and
  header geometry are unchanged.
- The shell owns the desktop sidebar and the mobile-shell breakpoint, and the
  page content's horizontal inset is 16px on mobile and 24px from `md`; the page
  header band matches that inset, and below `md` the content also reserves
  bottom space above the bottom navigation bar.
- The pinned chrome paints at `z-30`, above the tables' pinned identifying
  columns (`z-20`) and below `Sheet` and `Dialog` overlays (`z-50`). A narrow
  container's sticky shared pager paints at `z-[25]`, above the pinned columns
  and below the pinned chrome and overlays.
- The shared `Pagination` presentation is chosen by its containing card's own
  inline size through a container query, not by a viewport breakpoint.
- Every overlay — `Sheet`, `Dialog` and confirm `AlertDialog` — is modal:
  while one is open the page behind it does not scroll, Escape dismisses the
  topmost overlay unless a pending action holds it open, and focus returns to
  the control that opened it.
- Checked viewports are 375×667 and 412×915 for phones, 700×800 for tablet,
  and 1024×768, 1280×800 and 1280×720 for desktop; the breakpoints are `sm` 640px,
  `md` 768px and `lg` 1024px.

## Home

Route: `/` — the dashboard.

### Composition

The page header carries the Home title. Below it, the range selector
(`1D`, `1W`, `1M`, `1Y`, `ALL`) sits right-aligned.

Below `md`, a segmented `Portfolio` / `Price` selector sits directly below the
range selector and renders one section at a time: `Portfolio` is selected on
load and shows the portfolio section, while selecting `Price` shows the price
section. The selection is component state, never a URL parameter, and resets
to `Portfolio` on load; the selector is keyboard-operable and exposes the
selected option to assistive technology as a tab.

From `md` up the selector is not rendered and the sections form one vertical
stack, Portfolio then Price:

- **Portfolio section.** An empty ledger renders the empty card explaining
  that there is nothing to value yet and linking to Sources. A pending read
  renders the portfolio card skeleton; an error or offline read renders the
  error card with retry. With data, the portfolio card sits above the
  Breakdown and Warnings cards.
  - The portfolio card holds the total value and holdings, cost basis,
    unrealised gain, realised P&L line and range change, with the summary
    cards wrapping their own values and percentages and choosing one, two or
    three columns from the summary region's inline size.
  - Below `md`, the portfolio card keeps the total value and holdings, the
    freshness/coverage lines and the range-change figure visible while the
    cost basis, the known/estimated figures with their definition controls,
    the display-valuation warning, the unrealised gain (including BTC
    component and FX impact) and the realised P&L sit inside one
    collapsed-by-default "Cost basis & P&L" disclosure button with
    `aria-expanded`/`aria-controls`; expanding it reveals those unchanged
    figures, copy and tooltips with nothing dropped or duplicated. From `md`
    up no disclosure renders and the same figures stay in flow.
  - Known and estimated cost-basis figures stay visible under Cost basis
    (always in flow from `md` up, inside the mobile disclosure below `md`),
    with their definition controls opening tooltip overlays outside the card
    on hover, focus or tap, and adding no in-flow definition row.
  - The value chart keeps a fixed `h-64` frame. An empty or single-point
    series leaves the frame without plotted marks, while the card's
    unavailable or insufficient-data copy explains the state.
  - Below `md`, Breakdown and Warnings render as collapsed one-line
    disclosure rows carrying visible summaries — the source count for
    Breakdown and the pluralised warning count for Warnings, which stays
    visible while collapsed — with `aria-expanded`/`aria-controls`; expanding
    either reveals today's card content, links and copy, and a
    warnings-absent ledger renders no warnings row.
  - From `md` up Breakdown and Warnings render as cards as today. From `lg`
    up they share a two-column grid while the warnings card renders; when
    there are no warnings, the Breakdown card spans both `lg` columns rather
    than remaining in the grid's first column.
- **Price section.** The price card renders the spot price and freshness,
  range change, and the price chart. Loading, error/offline, unavailable spot
  and insufficient-data states are the same observable states as the field
  list defines.

### Viewport ladder

- **Base / mobile:** one column, a 16px horizontal shell inset with bottom
  space reserved above the bottom navigation bar fixed at the viewport bottom,
  and the page header as the sole top pinned chrome. The range selector is
  followed directly by the `Portfolio` / `Price` tab selector, and only the
  selected section is rendered. The portfolio's cost basis, unrealised and
  realised figures fold behind the collapsed "Cost basis & P&L" disclosure
  while the total value, holdings and range change stay visible; Breakdown
  and Warnings render as collapsed one-line disclosure rows with their visible
  summaries. Summary cards use the summary region's container width rather
  than viewport classes, and the charts fill the card width in their fixed
  height frame.
- **From `md`:** the bottom navigation bar is gone, the page header remains
  the sole top pinned chrome, the content inset becomes 24px, and the
  `Portfolio` / `Price` selector is absent with Portfolio stacked above
  Price. The mobile disclosure controls are absent: the portfolio figures stay
  in flow and Breakdown and Warnings render as cards.
- **From `lg`:** Breakdown and Warnings form two columns while Warnings is
  present, and Breakdown spans both columns when warnings are absent; the
  portfolio and price sections remain stacked. The page never scrolls
  sideways.

### Rendered states

- Mobile `Portfolio` / `Price` tab selector with `Portfolio` selected by
  default and only the selected section rendered; tabs are keyboard-operable
  and expose the selected option to assistive technology, and the selector is
  absent from `md` up.
- Below `md`, the collapsed "Cost basis & P&L" disclosure showing the total
  value, holdings and range change outside it and expanding to the existing
  cost-basis figures, definition controls, display-valuation warning,
  unrealised gain and realised P&L with nothing dropped or duplicated.
- Below `md`, Breakdown and Warnings as collapsed one-line disclosure rows
  with visible source-count and warning-count summaries, expanding to the
  unchanged card content and links, and no warnings row when the list is
  empty.
- Portfolio empty, loading skeleton, error/offline with retry, and shown.
- Portfolio empty state with exchange-agnostic copy that names no single
  exchange.
- Price loading skeleton, error/offline with retry, unavailable spot,
  insufficient range change, and shown.
- Portfolio warnings card with warning links, and no warnings card when the
  list is empty.
- Cost-basis definition overlay opened by hover, keyboard focus and tap,
  without moving the layout below the card.
- Charts in fixed frames with data marks only when the series has more than
  one plotted point; unavailable and insufficient-data copy otherwise.

What must not happen: the selected mobile tab must not appear in the URL; a
chart must not reserve a different height for empty
or single-point data or plot invented marks; a definition must not add an
in-flow row or hide the known/estimated figures; retired currency,
comparability or coverage captions must not return; a warnings-absent
Breakdown must not stay confined to one grid column; and the empty copy must
name no single exchange.

### What to match

The four display states, the fixed chart frame and its empty/single-point
behavior, the overlay definition controls, the summary cards containing their
values at narrow widths, and the two-column Breakdown/Warnings grid with the
full-width Breakdown fallback.

### What not to match

Exact tooltip placement or animation timing is not a criterion. Do not
reintroduce the retired portfolio captions or verdicts, and do not treat the
current one-column Breakdown placement as the target.

### Implementation references

Guides retrieved for this sitting: `accessibility`, `responsive-design`,
`interest-triggered-tooltips`, `size-aware-styling`. Reference only, never
criteria.

The release-readiness sitting also followed `accessibility`,
`content-first-noise-reduction` and `privacy`. Reference only, never
criteria.

## Activity

Route: `/activity` — the ledger movement list.

### Composition

The page header carries the Activity title. The ledger card contains the
filters, the movement table and the shared pager, and the undo bar sits
full-width below the card when the most recent deletion can still be undone.

- **Filters bar:** type, stored source, from date, to date and
  no-recorded-basis controls write the URL filters and reset the page when
  changed. Below `sm` the controls live behind a disclosure toggle that shows
  the active filter count; expanding it stacks the five controls
  full-width in one column, each at least 44px tall. From `sm` the bar is
  always shown and wraps.
- **Table:** date, type with pairing/group badges, unsigned-or-signed amount,
  BTC, description and source. The Date column, including its sort control,
  is pinned at the left edge with its inset separator. Rows open the shared
  event detail sheet.
- **Pagination:** the shared `Pagination` component, mounted once inside the
  ledger card. Its full row appears at and above the ledger card's 40rem
  inline size; below that, the compact Previous / page label / Next row is
  used with buttons at least 44px tall and the pager sticks to the bottom of
  the card while the table is in view.
- **Detail sheet:** the shared `Sheet` geometry through an Activity call-site
  width override — full-width below `sm`, `sm:max-w-sm` from `sm`, full
  height and internal scroll, opening at its top — never a custom Activity
  sheet.
- **Undo bar:** full-width below the table, wrapping its message and action
  without horizontal overflow at 375px; the undo action is at least 44px tall
  on mobile.

### Viewport ladder

- **Below `sm` (including 375px):** filters are behind the disclosure toggle
  and open as one full-width column with 44px-minimum controls; the ledger
  table may scroll horizontally with native scrolling while Date stays
  pinned; the compact pager sticks to the card bottom; the undo bar wraps; the
  detail sheet spans the full viewport width and opens at its top; the page
  itself never scrolls sideways.
- **From `sm`:** the filter toggle is absent and the filters are always in the
  wrapping bar; the detail sheet is capped at `sm:max-w-sm`.
- **Card inline width 40rem:** the pager switches between compact and full
  presentation by container query, independently of the viewport.
- **Narrow and mid-width desktop (including 768px):** the table may still
  scroll horizontally with the Date column pinned and native scrolling only.
  At a wide enough width the full table is visible without horizontal scroll.
  No custom edge fade or extra scroll hint is added.

### Rendered states

- Loading skeleton, error/offline with retry, empty filtered result, and
  populated movement rows with paired, grouped, pending, unpaired, dismissed
  and disposed badges as applicable.
- Filter disclosure collapsed and expanded, active-count visible only when
  non-zero, and URL state surviving reload while a filter change resets the
  page.
- Detail sheet open and closed, including edit pending/disabled states,
  classify, pair, group, ungroup, unlink, declare-disposal, delete and
  reassign controls, with write errors shown at the control that failed.
- Deletion confirmation pending, undo bar shown and enabled, undo pending
  disabled, and undo refusal when the source is gone.

What must not happen: the Date column and separator must not scroll away
while the table scrolls; the page must not scroll sideways; the detail sheet
must not substitute custom geometry; the ledger must not add a custom fade or
extra scroll hint; and the undo action must not fall below 44px on mobile.

### What to match

Shared Sheet geometry and internal scroll, full-width wrapping undo bar with a
44px mobile action, native horizontal scrolling with a pinned Date column and
inset separator, container-query pagination, and the mobile filter disclosure
with 44px controls.

### What not to match

Do not match a custom Activity sheet, custom scroll-edge effects or scroll
hints, or a compact undo action below 44px on mobile.

### Implementation references

Guides retrieved for this sitting: `responsive-table`, `dialog`,
`accessibility`, `form-factor-adaptation`. Reference only, never criteria.

## Sources

Route: `/sources` — accounts and their intake/detail flows.

### Composition

The page header carries the Sources title. An Add source action is right
aligned above the card holding the source table; loading, error/offline with
retry and empty states replace the table as the field list defines.

- **Table:** label, type, status, last synced and actions. The Source label
  column is pinned at the left edge with its inset separator. A source row's
  label control opens the Source details drawer; actions are offered by
  source kind (wallet sync/extend, Strike reconcile and remove on every row).
- **Overflow:** while the table overflows horizontally below `lg`, the table
  exposes a visible horizontal scroll affordance — a scrollbar, edge fade or
  hint — while the Source label column stays pinned with its inset separator
  and the page never scrolls sideways.
- **Source details drawer:** a shared `Sheet` that is full-width below `sm`,
  capped at 42rem (`max-w-2xl`) from `sm`, full height and internally
  scrollable. Strike sources show Statements and Api Key tabs; Coinbase and
  manual sources show the Statements panel alone; wallet sources show the
  wallet panel alone. Close remains reachable after scrolling in every source
  kind and drawer state.
- **Add source dialog:** the shared dialog with the intake selector, account
  and label rules, kind-specific fields, validation/refusal copy, import
  report disclosures and partial/refused results defined in the field list.
- **Row-label tooltip:** appears only when the rendered label actually
  overflows its 10rem cap, after font-ready and resize measurement, and closes
  on pointer leave or blur. Fitting labels show no tooltip.

### Viewport ladder

- **Below `sm` (including 375px):** the table is single-column in the shell
  inset and may overflow horizontally with its label column pinned; the
  source details drawer spans the full viewport width; row labels are capped
  at 10rem; the page never scrolls sideways.
- **From `sm` (640px):** the drawer is capped at 42rem (`max-w-2xl`).
- **Below `lg` (including 768px):** horizontal table overflow, when present,
  must show the visible scroll affordance and keep the label column pinned.
- **From `lg`:** the five-column table fits without horizontal overflow.

### Rendered states

- Loading skeleton, error/offline with retry, empty, and populated rows with
  status badges, `Never synced`, translated failure text, wallet scanning
  progress, extension answers and refusal rows.
- Source details drawer for every source kind and tab/panel, with entries
  checking/failed/settled states, statement records and unreadable-row
  disclosures, wallet no-scan/no-output/lower-bound/undecided/UTXO states,
  and API-key presence, add, remove, pending and error states.
- Coinbase drawer with Statements alone and no API-key tab or unavailable
  placeholder.
- Add source dialog for every intake, with label/descriptor validation,
  duplicate refusals, file selection, import report expansion, pending
  submit/disabled confirm, partial import and separate receipt-write
  failures.
- Remove confirmation states with exchange-agnostic copy, naming a forgotten
  stored key only for a source that holds one, a keyless or non-Strike source
  mentioning no key, Strike reconciliation dialog states, and row-label
  tooltip shown only for an overflowing label.

What must not happen: the label column must not unpin; a tooltip must not
appear for a fitting label or before measurement; a source row must not push
page-level horizontal scrolling; the drawer's close control must not become
unreachable after scrolling; horizontal table overflow must not be left
without any visible affordance; the Coinbase drawer must not show an API-key
tab or unavailable placeholder; and remove copy for a source without a stored
key must mention no key.

### What to match

The pinned label column and inset separator, a visible horizontal overflow
affordance below `lg`, the full-width-below-`sm` / `max-w-2xl`-from-`sm`
drawer with internal scroll and reachable Close, the add-source dialog
geometry, and the measured overflow-only label tooltip.

### What not to match

Do not prescribe one particular overflow cue beyond the requirement that a
cue is visible. Do not show the row-label tooltip for labels that fit.

### Implementation references

Guides retrieved for this sitting: `responsive-table`, `dialog`,
`interest-triggered-tooltips`, `forms`. Reference only, never criteria.

The release-readiness sitting also followed `accessibility`,
`content-first-noise-reduction` and `privacy`. Reference only, never
criteria.

## Settings

Route: `/settings` — local preferences, backup, privacy and danger actions.

### Composition

The page header carries the Settings title and description inside the pinned
band. Cards stack below it in this order: Preferences, Backup, the conditional
stored Strike key card, Your data & privacy, Delete all local data, and then a
collapsed Advanced / technical details disclosure containing Deployment and
Deleted entries.

- **Preferences:** display currency, language and theme selects with trimmed
  help copy: currency is used by the price card and chart while the portfolio
  stays in the ledger's currency; English is the only language available; and
  Theme carries no help line. Language remains the shipped enabled
  single-option selector (`English`); no fake extra locale and no disabled
  state.
- **Backup:** last-backup age and date, with export and restore flows in the
  shared dialog geometry, and one caveat sentence stating that browser data is
  not encrypted and may be cleared while the exported file keeps the ledger.
- **Your data & privacy:** one condensed statement covering the relay, direct
  read-only exchange calls and on-device CSV parsing, and the encrypted backup
  carrying the descriptor and any stored exchange key, followed by the single
  legal disclaimer in small muted text. No self-hosted/hosted columns and no
  mode badge.
- **Advanced / technical details:** a disclosure collapsed on load whose closed
  content is hidden and unreachable by keyboard and screen readers, with a
  focusable control at least 44px tall on mobile. Opening it reveals both cards
  unchanged:
  - **Deployment:** read-only static rows naming the relay endpoint as `/api`
    on this origin, the node and price provider defaults as `mempool.space`
    unless `CHAIN_UPSTREAM_BASE_URL` / `PRICE_PROVIDER_BASE_URL` is set, and the
    FX default as Frankfurter unless `FX_PROVIDER_BASE_URL` is set. No runtime
    hosted/self-hosted mode badge appears.
  - **Deleted entries:** a read-only list of every stored tombstone with its
    deletion and entry dates, translated entry type, sats amount and source
    and description, using explicit unrecorded/not-provided fallbacks for
    legacy or null provenance, sorted most-recent deletion first with an
    explicit empty state and no restore or un-delete control (ADR-0128).
- **Dialogs:** fit within `calc(100% - 2rem)` width and `calc(100dvh - 2rem)`
  height with internal scroll, so no action is clipped at narrow widths or
  short viewports.

### Viewport ladder

- **Below `sm` (including 375px):** cards stack full-width inside the shell's
  16px inset; Preferences is one column; the privacy card and disclosure stack
  single-column; dialogs fit within the margins above with internal scroll; the
  page never scrolls sideways.
- **From `sm` (640px):** Preferences uses three columns.
- **From `lg` (1024px):** cards remain stacked full-width above the Advanced
  disclosure.

### Rendered states

- Backup never-backed-up and age states; export and restore dialogs with
  passphrase mismatch, pending, disabled and failure messages; restore failure
  reasons from the field list.
- Condensed privacy statement with the legal disclaimer once, exchange-agnostic
  and with no single exchange named as the only supported source, and on-device
  CSV parsing.
- Advanced disclosure collapsed on load with Deployment and Deleted entries
  hidden and unreachable, and expanded with both cards visible and unchanged.
- Stored Strike key card hidden when none is stored, shown with forget
  confirmation pending and storage-write failure states.
- Deleted entries list empty state, populated rows with provenance, and legacy
  tombstones showing explicit unrecorded/not-provided fallbacks, with no
  restore or un-delete control.
- Delete-all confirmation, pending confirmation replacing the action,
  partial-clear report naming what was removed, and refusal-with-nothing-
  removed error.
- Preference writes persisting currency/theme/language, and storage-write
  errors shown beside the failed control.

What must not happen: no extra or fake locale option, no disabled language
selector, no runtime mode badge, no editable deployment fields, no page-level
sideways scroll, no dialog overflowing the width/height budget or clipping
its actions instead of scrolling internally, no legal disclaimer outside the
privacy card, and privacy copy must not name a single exchange as the only
supported source or claim a data flow beyond those stated.

### What to match

The card stacking and breakpoint columns, the single enabled English
selector and its trimmed help copy, the single caveat sentence on Backup,
the privacy card's statement and legal line, the collapsed Advanced
disclosure placement and accessible toggle, and dialogs constrained to the
viewport with internal scroll.

### What not to match

Do not match a fake second locale, a disabled language control, a
hosted/self-hosted mode badge or columns, editable deployment configuration,
a visible Deployment or Deleted entries card on load, or the current
unconstrained confirmation-dialog geometry.

### Implementation references

Guides retrieved for this sitting: `forms`, `responsive-design`, `dialog`,
`accessibility`, `form-factor-adaptation`. Reference only, never criteria.

The release-readiness sitting also followed `accessibility`,
`content-first-noise-reduction` and `privacy`. Reference only, never
criteria.

## Known gaps

- **Activity — undo action is below 44px on mobile.** The undo button uses
  the compact `size="sm"` button (`h-7`, 28px), below the 44px mobile minimum.
  The bar's placement and wrapping below the table already match.
- **Sources — table overflow has no visible affordance.** Below `lg`, the
  table exposes only native horizontal overflow in the shared table wrapper;
  it has no visible scrollbar treatment, edge fade or hint, so the required
  visible affordance is not yet present. The pinned label column and inset
  separator already match.
- **Sources — row-label tooltip does not re-measure on resize.** The label
  control measures on mount and after `document.fonts.ready`, but has no
  resize observation, so a label whose available width changes with a layout
  resize can keep a stale overflow verdict. Overflow-only display and closing
  on leave/blur already match.
- **Settings — confirmation alert dialogs do not carry the viewport-bounded
  dialog geometry.** The delete-all and stored-key confirmation
  `AlertDialog` content uses the default small alert width and has no
  `calc(100dvh - 2rem)` height limit or internal scroll region, unlike the
  export/restore `Dialog` content, so tall content can overflow rather than
  scroll inside the dialog. Preferences and Backup breakpoints
  already match, and the export/restore dialogs already satisfy
  the geometry.
