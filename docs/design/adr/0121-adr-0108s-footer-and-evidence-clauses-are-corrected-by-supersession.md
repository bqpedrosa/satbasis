# ADR-0121: ADR-0108's footer and evidence clauses are corrected by supersession

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-16
- Issues: #705
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0108 (the record whose
  two clauses are corrected), `apps/web/src/components/pagination.tsx`,
  `apps/web/src/components/pagination.test.tsx`,
  `apps/web/src/app/(app)/activity/_components/activity-screen.tsx`,
  `apps/web/messages/en.json`, `apps/web/playwright/activity.spec.ts` and
  `docs/design/field-lists/activity.md` (§Pagination)
- Supersedes: two clauses of ADR-0108. Nothing in ADR-0108 is edited, and no
  rule it states moves.

  1. ADR-0108 §Decision "The footer jumps"
     (`docs/design/adr/0108-activity-pages-by-offset-under-the-url.md:57-63`):

     > - **The footer jumps.** `ActivityPagination`
     >   (`apps/web/src/app/(app)/activity/_components/activity-pagination.tsx`)
     >   states "Page {page} of {totalPages}" (`Activity.pagination.pageOf`) and
     >   offers first, previous, a numbered window of up to five pages around the
     >   current page clamped into `[1, totalPages]`, next and last. The current
     >   page carries `aria-current="page"`; first and previous are disabled on
     >   page 1 and next and last on page Y. All copy goes through next-intl.

     That path is now deleted: the `ActivityPagination` line spells `<path>`,
     which is no file of this tree. The component, the message namespace, the
     five-page clamped window and the "up to five pages" count are displaced by
     §Decision's "The footer is the shared `Pagination`". The
     `Page {page} of {totalPages}` label, `aria-current="page"`, the disabled
     ends on page 1 and the last page, and next-intl as the copy source stand.

  2. ADR-0108 §Consequences evidence clause
     (`docs/design/adr/0108-activity-pages-by-offset-under-the-url.md:97-99`):

     > `ledger-table.test.tsx`'s `ActivityPagination` cases hold the
     > X-of-Y reading, the window, the marked current page and the disabled
     > ends

     that evidence gives way to §Decision's "The shared pager is held at
     `pagination.test.tsx` and `activity.spec.ts`": the component's pinned
     window, names, ellipsis, current-page marking, disabled ends, handler
     calls and label are held in
     `apps/web/src/components/pagination.test.tsx`, and the Activity footer's
     URL paging and current-page marking are held in
     `apps/web/playwright/activity.spec.ts`. The `activity-screen.test.tsx`
     URL-paging clause and the `activity.spec.ts` jump-and-reload clause beside
     it stand.

## Context

ADR-0108 was written before the shared pager existed. Its §Decision names the
Activity-local `ActivityPagination` component, its file under
`apps/web/src/app/(app)/activity/_components/` (deleted by this change), the
`Activity.pagination.*` copy namespace and a five-page window clamped into
`[1, totalPages]`. Its §Consequences sends a reader to
`ledger-table.test.tsx`'s `ActivityPagination` cases for the footer's X-of-Y
reading, window, marked current page and disabled ends.

The change this record lands with replaces that local component with the shared
`Pagination` in `apps/web/src/components/pagination.tsx`: it deletes
`activity-pagination.tsx`, removes the `Activity.pagination.*` keys from
`apps/web/messages/en.json` in favour of the shared `Pagination` namespace,
renders a boundary-aware numbered window instead of the clamped five-page one,
and deletes the `ActivityPagination` block from `ledger-table.test.tsx` in
favour of `apps/web/src/components/pagination.test.tsx`. A reader following
ADR-0108 lands on a deleted path, a missing copy key and a deleted case block;
the log is append-only (`docs/design/adr/README.md`), so the two clauses are
corrected here by name.

## Decision

### The footer is the shared `Pagination`

`apps/web/src/components/pagination.tsx` exports `Pagination`, taking
`{ page, totalPages, onPageChange }` and rendering a `<nav>` landmark named by
`Pagination.label` with first, previous, next and last icon-only `Button`s,
the visible `Page {page} of {totalPages}` label, and a boundary-aware numbered
window. Page 1 and the last page are always numbered; the current page's
three-page span (`page - 1 … page + 1`) merges with the first five pages near
the start or the last five near the end; a gap of two or more hidden pages
renders an ellipsis that is not a button, visually `aria-hidden` with an
`sr-only` `Pagination.morePages` description, while a single hidden page is
filled in as its number. Numbered controls expose `Pagination.goToPage`
(`Go to page N`) and the current page carries `aria-current="page"`; first and
previous are disabled on page 1 and next and last on the last page; all copy
comes from the shared `Pagination` message namespace in
`apps/web/messages/en.json`.

`ActivityScreen`
(`apps/web/src/app/(app)/activity/_components/activity-screen.tsx`) imports
`Pagination` from `@/components/pagination` (`:6`) and renders it in the footer
slot (`:228-232`). `ActivityPagination` and its `Activity.pagination.*` copy
are removed; no reference to either remains under `apps/web/src` or
`apps/web/messages`.

### The shared pager is held at `pagination.test.tsx` and `activity.spec.ts`

`apps/web/src/components/pagination.test.tsx` renders the shared component under
`NextIntlClientProvider` and holds the pinned boundary-aware sequences (37
pages at pages 1, 5, 10 and 37; 8 pages at page 4; 3 pages at page 1; 1 page),
page 1 and the last page numbered with the current page marked
`aria-current="page"`, the named navigation landmark and `Go to page N`
numbered controls, the ellipsis's `aria-hidden` glyph and `sr-only` `More
pages` description, the four icon-only ends' accessible names, each control's
handler target, the disabled ends and the visible `Page {page} of {totalPages}`
label.

`apps/web/playwright/activity.spec.ts` holds the Activity footer at 375×667 and
1280×800: the paging URL behaviour stays ADR-0108's, and the current-page
`aria-current="page"` marking updates after paging. The deleted
`ActivityPagination` block in `ledger-table.test.tsx` has no replacement there;
the shared pager has its own unit seam.

## Consequences

- **The superseded words are printed from a fresh checkout.** `sed -n
  '57,63p;97,99p'
  docs/design/adr/0108-activity-pages-by-offset-under-the-url.md` prints both
  quoted clauses as written, still naming `ActivityPagination`, its
  `apps/web/src/app/(app)/activity/_components/activity-pagination.tsx` path
  and `ledger-table.test.tsx` because ADR-0108 is not edited; this record is
  where the correction is found.
- **The footer is the shared component.** `sed -n '28,80p'
  apps/web/src/components/pagination.tsx` prints `buildPaginationItems` and
  `Pagination`'s `useTranslations("Pagination")`, and `sed -n '6p;228,232p'
  'apps/web/src/app/(app)/activity/_components/activity-screen.tsx'` prints the
  import from `@/components/pagination` and the footer render.
- **The copy namespace is the shared one.** `sed -n '6,15p'
  apps/web/messages/en.json` prints the `Pagination` namespace with `label`,
  `previous`, `next`, `first`, `last`, `pageOf`, `goToPage` and `morePages`, and
  `rg -n 'ActivityPagination|Activity\.pagination|activity-pagination'
  apps/web/src apps/web/messages docs/design/field-lists` prints nothing.
- **The deleted component and case block are gone.** No
  `activity-pagination.tsx` exists under
  `apps/web/src/app/(app)/activity/_components/`, and `rg -n 'ActivityPagination'
  'apps/web/src/app/(app)/activity/_components/ledger-table.test.tsx'` prints
  nothing.
- **The shared pager's seams carry the evidence.** `sed -n '37,132p'
  apps/web/src/components/pagination.test.tsx` prints the pinned window cases,
  the landmark and `Go to page N` names, the ellipsis semantics, the four ends'
  names and handler targets, the disabled ends and the page label; `rg -n
  'pagination-page-number|aria-current' apps/web/playwright/activity.spec.ts`
  prints the current-page marking checks in the Activity cases.
- **The specification states the shared pager.** `sed -n '102,114p'
  docs/design/field-lists/activity.md` prints §Pagination's shared `Pagination`
  namespace, chevron end names, numbered `Go to page N` controls and
  boundary-aware window, with the presentation rows unchanged.
- **No accepted record is edited.** `git log --oneline -1 --
  docs/design/adr/0108-activity-pages-by-offset-under-the-url.md` prints the
  commit that wrote ADR-0108, not this change's; `git show --stat HEAD` names
  this record and the index row in `docs/design/adr/README.md` and no edited
  accepted record.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh 705` runs the project's gates over the tree this
  record lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Editing ADR-0108 in place.** The log is append-only; the correction is this
  record, and the accepted record keeps its bytes.
- **Moving ADR-0108's URL, filtering, count or cursor-removal rules.** Those
  clauses are unchanged and keep their evidence.
- **Changing the shared pager's behaviour, copy or seam in this record.** The
  correction names what the change already delivered.
