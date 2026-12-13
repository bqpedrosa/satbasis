# ADR-0108: Activity pages by offset, under the URL

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-13
- Issues: #608 (part of #600; spec #601)
- Supersedes: ADR-0018's cursor clause — its §Decision bullet giving
  `LedgerRepository` a
  `queryEvents(query?: LedgerEventQuery): Promise<CursorPaginatedResponse<LedgerEvent>>`
  method whose opaque cursor encodes `(occurredAt, id)` with `packages/core`
  owning the codec, and its §Consequences bullet that `packages/core` owns
  the §4.3 cursor envelope type *for the ledger port*. ADR-0018's remaining
  clauses stand, and no accepted record is edited.
- Reads: ADR-0018 (the cursor clause superseded here), ADR-0079 (the
  chain-history relay that keeps reading the §4.3 cursor envelope),
  `CONTRIBUTING.md` §4.3 (offset paging for tables where direct page jumping
  is required; cursor paging mandatory for high-frequency or real-time
  feeds), `docs/design/field-lists/activity.md` §URL state and §Pagination

## Context

ADR-0018 gave the ledger port a cursor query because #91's Activity feed
paged the local store and no caller existed before it. The feed's page
position stayed in component state, so a reload always returned to the
first page, the footer could only step one cursor at a time, and no total
was ever stated. Spec #601 settles the replacement: page position is URL
state beside `type` and `order`, the size is fixed at 20, the total pages
are the ceiling of the filtered total over 20, and the footer jumps
directly. The offset query the screen now reads (`queryEventPage`, with its
filtered `total`) already landed on the port by #605–#607.

## Decision

**Activity pages by offset. The `page` URL parameter is the page position,
and `queryEventPage` is the only page query the ledger port carries.**

- **URL state, defaults omitted.** `page` joins `type` and `order` in
  `useActivityFilters`
  (`apps/web/src/app/(app)/activity/_lib/use-activity-filters.ts`), written
  with `router.replace` and scroll disabled. Absent or `1` is the first
  page and the parameter is omitted from the URL; later pages write
  `?page=N`. Page size is fixed at 20 — no `pageSize` parameter exists.
- **Invalid and past-the-end pages resolve individually.** A value that is
  not a positive integer reads as page 1, leaving `type` and `order`
  untouched, mirroring `parseType`/`parseOrder`, and is not rewritten. A
  page past the last page clamps with the URL replaced to the last page, or
  to page 1 (parameter omitted) with the empty state when the filtered
  total is zero. Changing `type` or toggling `order` removes the `page`
  parameter in the same replace, so the new filtered set starts at its
  first page.
- **The count is the filtered total.** `useLedgerEvents` calls
  `queryEventPage` and derives
  `totalPages = max(1, ceil(total ÷ 20))` from the returned filtered
  `total`, never from a store count. The count is over ledger events, so a
  rendered page may hold fewer movement rows when a pair collapses.
- **The footer jumps.** `ActivityPagination`
  (`apps/web/src/app/(app)/activity/_components/activity-pagination.tsx`)
  states "Page {page} of {totalPages}" (`Activity.pagination.pageOf`) and
  offers first, previous, a numbered window of up to five pages around the
  current page clamped into `[1, totalPages]`, next and last. The current
  page carries `aria-current="page"`; first and previous are disabled on
  page 1 and next and last on page Y. All copy goes through next-intl.
- **This is §4.3's offset case.** `CONTRIBUTING.md` §4.3 reserves offset
  paging for static tables where direct page jumping is required, which a
  local-store ledger table is; the cursor case remains mandatory for
  high-frequency or real-time feeds, which this screen is not.

## Consequences

- **The cursor query is removed, not left exported unused.**
  `queryEvents` and `LedgerEventQuery` leave the `LedgerRepository` port
  (`packages/core/src/ledger/repository.ts`), the Dexie implementation and
  the `@/lib/db` barrel; the codec
  (`encodeLedgerEventCursor`/`decodeLedgerEventCursor`/`LedgerEventCursor`,
  from the ledger cursor codec module this change removes) goes with it, its
  only production callers having been the query and the hook it replaces.
  `QUERY_KEYS.ledger.events` keys on `{type, order, page}`. The Dexie
  `orderedCollection` that `queryEventPage` builds on survives without its
  cursor positions. `rg -n 'queryEvents|LedgerEventQuery' apps/web/src
  packages/core/src` prints nothing over the landed tree.
- **The §4.3 cursor envelope survives.** `CursorPaginatedResponse` and
  `paginateByCursor` in `packages/core` remain for the chain-history relay
  (ADR-0079); only the ledger port's cursor query retires.
- **The offset behaviour is held at its seams.**
  `apps/web/src/lib/db/ledger-repository.test.ts`'s `queryEventPage` cases
  hold the filtered `total` and the past-the-end page;
  `apps/web/src/hooks/use-ledger-events.test.tsx` holds the offset pages,
  the page count derived from the filtered total, and the last page a
  past-the-end request reports;
  `apps/web/src/app/(app)/activity/_lib/use-activity-filters.test.tsx`
  holds the omitted first page, the written later pages and the removal on
  a type or order change;
  `apps/web/src/app/(app)/activity/_components/activity-screen.test.tsx`'s
  URL-paging cases hold the invalid fallback, the single replace clamping
  a past-the-end page, and the zero-total clamp to page 1 with the empty
  state; `ledger-table.test.tsx`'s `ActivityPagination` cases hold the
  X-of-Y reading, the window, the marked current page and the disabled
  ends; and `apps/web/playwright/activity.spec.ts` jumps to the last page
  and reloads back onto it under the same filters.
- **The current specification states the offset reading.**
  `docs/design/field-lists/activity.md` §URL state, §Pagination, its
  contract row and its Unknowns now specify the `page` parameter instead of
  the cursor walk this record retires.

## Non-goals

- **Removing the shared §4.3 cursor envelope.** Declined: ADR-0079's
  chain-history relay reads it; only the ledger port's cursor query
  retires.
- **A URL `pageSize` parameter, or any size other than 20.** Declined:
  spec #601 fixes the size at 20.
- **Editing ADR-0018 in place.** Declined: records are append-only; this
  record supersedes its cursor clause by name.
