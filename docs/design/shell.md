# App shell

The shared frame every screen under `apps/web/src/app/(app)` renders
inside. The shell owns the top chrome so a screen never re-implements it.

## Pinned page header and mobile bottom navigation

Below the `md` breakpoint the mobile top bar is gone and the page header is the
sole top pinned chrome; from `md` up the page header alone stays pinned at the
top of the viewport with the desktop geometry unchanged.

- The page header is the shared `PageHeader` in
  `apps/web/src/components/page-header.tsx`: a full-bleed, opaque band
  spanning the main content region edge to edge. On mobile it spans the full
  viewport width and pins at the viewport top with positive rest spacing above
  and below its heading (and below the Settings description) at rest and while
  stuck; on desktop it spans from the sidebar edge to the viewport's right
  edge.
- The band's horizontal inset matches the page content inset: 16px on mobile
  and 24px from `md`, the same `p-4 md:p-6` inset the shell gives the page
  content. Its own vertical padding keeps the same positive spacing above
  and below the heading, and below the Settings description, at rest and
  while stuck.
- The page-header band draws no bottom hairline (`border-b`) at rest or while
  stuck.
- Below `md` a persistent bottom navigation bar is fixed to the bottom of the
  viewport with the four destinations Home, Activity, Sources and Settings in
  order, reusing the sidebar's `Shell.nav.*` labels and active-route rule
  (`/` exact, nested routes by prefix) with `aria-current="page"` on the
  current destination. It sits at `z-30`, paints an opaque `bg-background`
  surface with a top hairline, applies bottom padding from
  `env(safe-area-inset-bottom)`, and the shell's main content reserves bottom
  space so the last content scrolls clear of it.
- From `md` upward the bottom navigation bar is absent and the desktop
  sidebar, no-toggle expanded state and header geometry are unchanged.
- The page-header band (and, below `md`, the bottom navigation bar) are opaque
  with `bg-background`, so scrolled table rows, cards and other content never
  paint over or show through them.
- The title and optional description stay together as part of the single
  pinned page-header block; on Settings the description stays inside the
  band below the title.

Every screen composes the shared `PageHeader` and shell layout; a screen
does not add its own sticky header rule, and `PageHeader`'s public props
remain `title` and optional `description`.

## Layering

The page header, and below `md` the bottom navigation bar, paint at `z-30`,
above the tables' pinned identifying columns (`z-20` in
`apps/web/src/app/(app)/activity/_components/ledger-table.tsx` and
`apps/web/src/app/(app)/sources/_components/source-list.tsx`) and below the
sheet and dialog overlays (`z-50` in the vendored `Sheet` and `Dialog`
primitives). On a narrow container the shared pager's sticky surface paints at
`z-[25]`, above those `z-20` pinned columns and below the `z-30` pinned chrome
and the `z-50` overlays. No file under `apps/web/src/components/ui` changes to
carry this rule.

The implementation home for this contract is the shared shell and header:
`apps/web/src/components/page-header.tsx`,
`apps/web/src/components/mobile-bottom-nav.tsx` and
`apps/web/src/app/(app)/layout.tsx`.

## Shared pagination pager

The shared `Pagination` component in
`apps/web/src/components/pagination.tsx` chooses its full or compact
presentation from its containing card's own inline size through a CSS
container query, never from a viewport breakpoint. The Activity ledger card is
the named inline-size query container: at and above its 40rem container width
the full row shows First, Previous, the page label, the boundary-aware
numbered window (with its non-button `aria-hidden` ellipsis when pages are
hidden), Next and Last visible in one row in reading order, in one left-aligned
cluster with a uniform small gap. Below that container width the compact row
shows only Previous, the page label and Next on one non-wrapping line, with
both buttons at least 44px tall; First, Last and the numbered window stay
mounted but hidden and unreachable. Both presentations share the single
`<nav>` landmark, its names, labels, disabled-end contract, boundary-aware
window and handler targets, and the component is mounted once per screen.

On a narrow container the one pager is `sticky bottom-0` inside the ledger card
with an opaque `bg-card` surface and its top border, painting above the pinned
table columns (`z-20`) and below the sheet and dialog overlays (`z-50`). It is
visible and tappable whenever any of the table is in view, and at the card's
end it settles in normal flow below the table and last row. The card clips its
rounded border with `overflow-clip` rather than a scroll container so the
sticky pager positions against the page while the card's corners stay clipped.
At and above the container width the pager is `static` in normal flow below the
table and is not pinned.

## Shared legal disclaimer footer

Surfaces: Home (`/`), Activity (`/activity`), Sources (`/sources`) and Settings
(`/settings`).

### Composition

The shared shell renders one legal and tax disclaimer footer once on all four
app surfaces, after the screen content inside the shared `(app)` shell's
content wrapper, not duplicated per screen. It is a semantic `<footer>` element
in normal flow, left-aligned at the full content width within the existing 16px
mobile / 24px `md+` inset. The content wrapper is a flex column with the screen
content in a `flex-1` region and the footer last, so on a short page the footer
sits at the bottom of the visible content area, and on a long page it follows
the content and scrolls with the page. It is not fixed or sticky, adds no link
or interactive control, and never paints over the fixed mobile bottom
navigation (`z-30`) or the sheet and dialog overlays (`z-50`).

The footer uses small muted text (`text-xs text-muted-foreground`) with a top
hairline separator and space above, matching the shared shell's existing content
insets, background and muted-text presentation. The copy is the message key
`Shell.disclaimer` (`satbasis is a local-first portfolio and cost-basis tracker.
Figures are estimates for information only — not financial, tax, or legal
advice. Verify calculations against your records and consult a qualified tax
professional.`), left-aligned and wrapped within the content width with no
horizontal overflow. The shell's existing bottom padding
(`pb-[calc(6rem+env(safe-area-inset-bottom))]`, `md:p-6`) keeps it clear of the
mobile bottom nav and the safe area.

### Viewport ladder

Checked at 375×667 and 412×915 (mobile), 700×800 (tablet), and 1024×768,
1280×800 and 1280×720 (desktop). Below `md`, the footer appears above the fixed
mobile bottom nav with the existing bottom padding; from `md` up the bottom nav
is absent and the desktop content inset applies. No horizontal scroll appears at
any checked viewport.

### Rendered states

Present on all four screens in empty, loading, error and populated states. Short
content places it at the bottom of the visible content area, while long content
places it after the content in normal flow. With a sheet or dialog open it
remains on the page behind the modal and is covered by the overlay. It is never
obscured by the mobile bottom nav, pagers or pinned table columns.

### What to match

The shared shell's existing content insets, background and muted-text
presentation; the existing fixed mobile bottom nav and its reserved bottom
space.

### What not to match

Do not add a fixed or sticky disclaimer strip or a second fixed bottom chrome,
do not put the disclaimer in the pinned page header or sidebar, and do not
duplicate it per screen. Do not alter the Settings trust statement or the Home
display-valuation warning.

### Implementation references

Guides retrieved for this sitting: `accessibility`, `privacy`. Reference only,
never criteria.
