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
  the top of the viewport while the document scrolls.
- The page header is the shared `PageHeader` in
  `apps/web/src/components/page-header.tsx`: one block holding the level-1
  heading and, where present, the optional description. On mobile it sits
  directly beneath the mobile top bar; on desktop it is the top of the
  pinned chrome.
- Both elements are opaque with `bg-background`, so scrolled table rows,
  cards and other content never paint over or show through them.
- Both carry the bottom hairline (`border-b`), which separates the stack
  from the document scrolling beneath it.
- The title and optional description stay together as part of the single
  pinned page-header block.

Every screen composes the shared `PageHeader` and shell layout; a screen
does not add its own sticky header rule, and `PageHeader`'s public props
remain `title` and optional `description`.

## Layering

The pinned stack paints at `z-30`, above the tables' pinned identifying
columns (`z-20` in `ledger-table.tsx` and `source-list.tsx`) and below the
sheet and dialog overlays (`z-50` in the vendored `Sheet` and `Dialog`
primitives). No file under `apps/web/src/components/ui` changes to carry
this rule.

The implementation home for this contract is the shared shell and header:
`apps/web/src/components/page-header.tsx` and
`apps/web/src/app/(app)/layout.tsx`.
