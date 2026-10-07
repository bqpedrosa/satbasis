# ADR-0005: LedgerEvent is a Zod discriminated union in packages/core

- Status: Accepted
- Date: 2026-10-07
- Issues: #30, #43

## Context

The skeleton defines `LedgerEvent` as a flat record with every field present and
most nullable, and `apps/api` hand-mirrors it as a flat Zod object. That permits
illegal states: an `acquisition` with a `txid`, a `selfTransferOut` with a
`classification`, an event missing a field its type needs. For a cost-basis tool
those errors are silent and have tax consequences. #30's acceptance criteria
already require a Zod discriminated union with inferred types.

## Decision

`packages/core` defines `LedgerEvent` as a Zod discriminated union on `type`.
Each variant declares only the fields that are valid for it. TypeScript types
are inferred with `z.infer`; no hand-written mirror exists. The exact field set
of each variant is fixed by the consolidated field list (#43) before the union
is written, not invented alongside it.

## Consequences

- The parser, the API schemas, the mocks and the mock drift test handle each
  variant. This is more code than one flat record, and it is the point.
- `apps/api` may flatten a variant into a uniform row for a table, but that is a
  transport DTO; the domain stays a union.
- This ADR supersedes the flat `LedgerEvent` type introduced with the skeleton.
