# ADR-0018: The ledger port gains a cursor query on `(occurredAt, id)`

- Status: Accepted
- Date: 2026-10-13
- Issues: #31, #91
- Supersedes: the cursor clause of ADR-0016 and the §4.3 envelope clause of
  ADR-0006

## Context

ADR-0016 kept `LedgerRepository` to `upsertEvents`, `listEvents` and `clear`,
and deferred a cursor method "until a caller exists and a cursor is defined".
#91 is that caller: the Activity feed reads the local store and pages it, and
the store is the only reader.

ADR-0016 guessed a compound cursor on `(updatedAt, id)`. `updatedAt` is the
local last-modified stamp written by pairing and classification, so it reorders
rows whenever a user pairs or classifies an event. It is the wrong axis for a
chronological feed. `occurredAt` is stable for the life of an event.

ADR-0006 keeps the §4.3 `CursorPaginatedResponse<T>` envelope in `apps/api`.
`packages/core` already owns that type (`src/contract/index.ts`) and the
`paginateByCursor` helper that produces it, so the package is no longer
HTTP-agnostic on this one shape. The feed reads the store directly, with no HTTP
hop, and paging over the local store must still hand the caller the same
`nextCursor`/`prevCursor`/`hasNextPage` shape.

## Decision

`LedgerRepository` gains one read method:

- `queryEvents(query?: LedgerEventQuery): Promise<CursorPaginatedResponse<LedgerEvent>>`,
  filtering by `type` when given, ordering by `occurredAt` with `id` as the
  tie-break, and returning the §4.3 cursor envelope. The cursor is opaque and
  encodes `(occurredAt, id)`; `packages/core` owns its codec.

`eventsSince` is still not declared: no incremental sync exists, and the feed
query is not a sync primitive.

## Consequences

- The superseded `(updatedAt, id)` clause of ADR-0016 does not apply.
- `packages/core` owns the §4.3 cursor envelope type for the ledger port. The
  endpoint DTOs and the §4.7 `ApiResponse<T>` envelope stay in `apps/api`.
- Paging is stable across pairing and classification, because neither changes
  `occurredAt`.
- The store arbitrates nothing; the re-import merge stays in
  `mergeImportedEvents`.
