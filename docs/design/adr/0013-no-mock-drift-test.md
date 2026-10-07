# ADR-0013: No mock drift test

- Status: Accepted
- Date: 2026-10-07
- Issues: #30

## Context

ADR-0006 lists a "mock drift test" as a consequence of schema ownership: parse
each MSW domain payload against the core schemas. #30 implemented the core Zod
schemas and made `apps/api` compose its price and portfolio response schemas
from them.

A first version of the drift test parsed `makeDemoLedgerEvents()`,
`makePortfolioSnapshot()` and `makePriceSeries()` against `ledgerEventSchema`,
`portfolioSnapshotSchema` and `priceSeriesSchema`.

## Decision

Do not add the mock drift test.

The mocks are already typed against `@zk-sats/core`, so a changed field name or
shape is a compile error before the test runs. Parsing only adds the constraints
the type system cannot express (`int`, `min`, non-negative), and the fixtures are
deterministic, so the assertion never fires unless a fixture or schema changes.
The version written parsed the fixtures directly rather than the handler
responses, so it did not exercise the MSW path the app consumes. Driving the
real handlers was considered and judged not worth the maintenance for the MVP.

Schema ownership does not depend on the test: the de-duplication of the
`apps/api` price and portfolio response schemas is the value, and it holds on
its own.

## Consequences

- The mock drift test consequence in ADR-0006 is superseded by this ADR.
- If a runtime check of mock payloads is wanted later, add a contract test that
  drives the handlers and parses the returned `data`, with the producer that
  makes it worthwhile.
