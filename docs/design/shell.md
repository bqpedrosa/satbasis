# App shell

The shared frame every screen under `apps/web/src/app/(app)` renders
inside. The shell owns the top chrome so a screen never re-implements it.

## Pinned page header and mobile top bar

The mobile top bar and the page header form one pinned stack above the
scrolling document on all four screens (Home, Activity, Sources and
Settings) on mobile; from the `md` breakpoint the top bar is hidden and the
page header alone is the pinned chrome at the top of the viewport.

- The mobile top bar is the existing `h-12 md:hidden` element holding the
  sidebar trigger in `apps/web/src/app/(app)/layout.tsx`. It stays pinned at
  the top of the viewport while the document scrolls and keeps its own
  bottom hairline (`border-b`).
- The page header is the shared `PageHeader` in
  `apps/web/src/components/page-header.tsx`: a full-bleed, opaque band
  spanning the main content region edge to edge. On mobile it spans the full
  viewport width and sits directly beneath the mobile top bar; on desktop it
  spans from the sidebar edge to the viewport's right edge and is the top of
  the pinned chrome.
- The band's horizontal inset matches the page content inset: 16px on mobile
  and 24px from `md`, the same `p-4 md:p-6` inset the shell gives the page
  content. Its own vertical padding keeps the same positive spacing above
  and below the heading, and below the Settings description, at rest and
  while stuck beneath the mobile top bar.
- The page-header band draws no bottom hairline (`border-b`) at rest or while
  stuck; the mobile top bar keeps its own bottom border as the only hairline
  in the stack.
- Both the mobile top bar and the page-header band are opaque with
  `bg-background`, so scrolled table rows, cards and other content never
  paint over or show through them.
- The title and optional description stay together as part of the single
  pinned page-header block; on Settings the description stays inside the
  band below the title.

Every screen composes the shared `PageHeader` and shell layout; a screen
does not add its own sticky header rule, and `PageHeader`'s public props
remain `title` and optional `description`.

## Layering

The pinned stack is the page header and, on mobile, the top bar; it paints at
`z-30`, above the tables' pinned identifying columns (`z-20` in
`apps/web/src/app/(app)/activity/_components/ledger-table.tsx` and
`apps/web/src/app/(app)/sources/_components/source-list.tsx`) and below the
sheet and dialog
overlays (`z-50` in the vendored `Sheet` and `Dialog` primitives). On a narrow
container the shared pager's sticky surface paints at `z-[25]`, above those
`z-20` pinned columns and below the `z-30` pinned stack and the `z-50`
overlays. No file under `apps/web/src/components/ui` changes to carry this
rule.

The implementation home for this contract is the shared shell and header:
`apps/web/src/components/page-header.tsx` and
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
