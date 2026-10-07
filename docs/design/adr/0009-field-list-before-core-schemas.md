# ADR-0009: Consolidate the contract and field list before deriving core schemas

- Status: Accepted
- Date: 2026-10-07
- Issues: #43, #30

## Context

#30 begins: "Do not begin this until Design and UI skeleton has produced the API
contract and the per-screen field list." #43 is that consolidation: for every
screen, every value and its source, plus removal candidates and unknowns. #43's
acceptance criteria hand the survivors of the old contract to #30 as the input
for the core Zod schemas.

A plan to move the schemas into core before finishing the field list would guess
at which fields the screens need. The result is fields nobody displays and
missing fields a screen requires.

## Decision

Finish #43 first: the home and activity field lists, the consolidated field
list, removal candidates, unknowns, and the `lib/contract` update. Only then
derive the core Zod schemas (#30). The schemas are written from confirmed
shapes, not alongside them.

## Consequences

- The schema work is blocked on #43, deliberately.
- Any screen field not in the consolidated list is a guess and is recorded as an
  unknown rather than encoded into a schema.
