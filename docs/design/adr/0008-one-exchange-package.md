# ADR-0008: One exchange package, not one per exchange

- Status: Accepted (deferred; nothing is built now)
- Date: 2026-10-07
- Issues: #30

## Context

More exchanges are coming, and each will need its own CSV mapping. A package per
exchange would multiply scaffolding, tsconfig and boundary configuration for no
isolation benefit: the dialects share one tokenizer (ADR-0001) and one domain
model.

## Decision

If an exchange boundary is ever needed, it is a single `packages/exchange`, not
one package per exchange. No such package is created now; exchange parsing lives
in `packages/core` behind the shared tokenizer.

## Consequences

- Re-evaluate only when a non-Strike exchange lands and its dependencies would
  not belong in core.
- Until then, `packages/core/src/<exchange>-csv/` is the mapper's home.
