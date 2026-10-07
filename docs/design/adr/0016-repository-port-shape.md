# ADR-0016: The repository port carries events and deposits, in domain terms

- Status: Accepted
- Date: 2026-10-07
- Issues: #30, #31

## Context

ADR-0004 requires storage to be reached through a port declared in domain terms,
with no storage type crossing it. #30 names three methods: `upsertBatch`,
`listByAccount` and `eventsSince`.

Two of them do not fit the domain. There is no `Account` entity: a Strike
account is a `Source` of kind `strike-api`, and a wallet is a `Source` of kind
`wallet`, so `listByAccount` has no argument type. `eventsSince` exists for
incremental sync, which does not exist, and a single import stamps every row
with the same `updatedAt`, so a cursor on that stamp alone either skips the whole
batch or re-reads it forever.

Separately, `parseStrikeCsv` produces `StrikeCsvDeposit` reconciliation records
that are not `LedgerEvent`s (ADR-0003) and need to be stored for #31 to
reconcile against `/v1/deposits`.

## Decision

`packages/core` declares two ports, in domain terms only:

- `LedgerRepository`: `upsertEvents`, `listEvents`, `clear`.
- `DepositRepository`: `upsertDeposits`, `listDeposits`.

Deposits get their own port because they never reach the accounting engine and
#31 owns their reconciliation; keeping them out of `LedgerRepository` keeps the
event log's port about events. No Dexie or storage type crosses either port.

`eventsSince` is not declared until a caller exists and a cursor is defined. If
one is needed later it is a compound cursor (`updatedAt` plus `id`) or an import
sequence, not a bare millisecond stamp.

## Consequences

- `listByAccount` and `eventsSince` do not ship without a caller or a type.
- #31 can persist deposits without widening the event port.
- The ports stay shaped by the rule that events are the single source of truth
  and everything derived is recomputed.
