# ADR-0006: Domain schemas live in core; transport schemas live in apps/api

- Status: Accepted
- Date: 2026-10-07
- Issues: #43, #30

## Context

The Strike CSV handover proposed moving every response Zod schema plus the §4.3
`CursorPaginatedResponse<T>` and §4.7 `ApiResponse<T>` envelopes into
`packages/core`. That would make the pure domain package aware of HTTP.
CONTRIBUTING §6.5 keeps runtime schemas in `apps/api` until a second app must
run the same schema, and §5.2 restricts `apps/web` to type-only imports from
`apps/api`. The reason the handover wanted runtime schemas in a shared place is
the plan for a mock drift test.

## Decision

- `packages/core` owns the domain schemas: `LedgerEvent`, `Source`, `Wallet`,
  `Address`, `Utxo`, price types and their inferred types.
- `apps/api` owns endpoint DTOs (query, route and body schemas) and the §4.3 and
  §4.7 envelopes. Response schemas compose the core domain schemas.
- `apps/web` imports types from `apps/api` through `AppType` inference, and may
  import core runtime schemas for mock drift tests.
- No `@zk-sats/contract` package is created. Revisit only if a second app must
  run transport schemas and putting them in core would violate its purity.

## Consequences

- `packages/core` stays HTTP-agnostic.
- The mock drift test validates domain payloads against core schemas. Envelope
  conformance stays compile-time through `AppType`.
- Moving a transport schema to core now requires evidence that a second app must
  run it.
