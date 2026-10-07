# ADR-0011: The LedgerEvent union ships all five variants up front

- Status: Accepted
- Date: 2026-10-07
- Issues: #30, #43

## Context

After ADR-0010 the taxonomy is five types: `acquisition`, `disposal`,
`selfTransferOut`, `selfTransferIn` and `unknownBasisAcquisition`. Only two have
a producer today. The alternative was to put only the two produced variants in
the union and add the rest when #32/#33 build their producers.

Every consumer switches on `type`, so the *set* of variants determines how much
code changes when a variant is added. TypeScript makes an exhaustive `switch` a
compile error when a variant is missing, which is the desired safety but also
means a later addition sweeps the parser, the API schema, the mocks, the drift
test and the accounting engine at once.

## Decision

Define all five variants in the `packages/core` union now. The set is fixed.

Each variant's **fields** are frozen only once the consolidated field list (#43)
confirms them. The three producer-less variants (`disposal`, `selfTransferIn`,
`unknownBasisAcquisition`) are written from the semantics #30 already states and
marked provisional in #43.

## Consequences

- #33 and #32 add producers without reshaping the domain type, and the
  exhaustive handlers are written once.
- Producer-less variants carry no runtime data until their epic lands. They must
  not be fabricated in mocks or fixtures as if a producer existed.
- `disposal` still has no producer and no sample: a Strike `Sell` must be
  exported before its mapping is real.
- #30's acceptance criteria change from "a discriminated union" to "a union of
  these five variants".
