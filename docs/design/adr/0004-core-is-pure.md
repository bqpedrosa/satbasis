# ADR-0004: packages/core stays pure and dependency-thin

- Status: Accepted
- Date: 2026-10-07
- Issues: #30, #64

## Context

The domain model, parser and accounting engine must survive a future
re-platform, and the highest-value invariants in this product are arithmetic
ones. A framework, DOM or storage import in `packages/core` would make the
domain untestable in isolation and couple it to a platform.

## Decision

`packages/core` may not import `apps/*` (bare or relative), `dexie`, or any
Node/browser built-in module. Libraries that are platform-neutral, such as
`zod` and `papaparse`, are allowed. The rule is enforced mechanically by
`scripts/check-boundaries.mjs` §5.1, which runs as part of `pnpm lint`.

## Consequences

- Storage is reached through a port declared in domain terms; no Dexie type
  crosses it.
- The rule fails before review rather than in review.
- Adding a dependency to core now requires it to be platform-neutral.
