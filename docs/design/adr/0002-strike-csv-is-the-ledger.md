# ADR-0002: The Strike statement is the ledger of record; the API is enrichment

- Status: Accepted
- Date: 2026-10-07
- Issues: #30, #64

## Context

The public Strike API cannot list purchases or sends. Verified against a live
read-only key:

- `GET /v1/balances`, `/v1/deposits` and `/v1/rates/ticker` return 200.
- `GET /v1/payments`, `/v1/transactions`, `/v1/currency-exchanges`,
  `/v1/activities`, `/v1/ledger` and `/v1/statement` return 404.
- Of the statement rows, `Deposit` 6/6 matched `/v1/deposits`; `Purchase` 0/30
  and `Send` 0/1 matched anywhere. A statement `Transaction ID` does not resolve
  on `/v1/payments/{id}`.

The dashboard reads from a private backend the public API does not expose.

## Decision

For a Strike account, the monthly account-statement CSV is the complete ledger.
The API is enrichment: current balances, deposits and rates. Parsed statement
events are authoritative over anything the API could say about them.

## Consequences

- Sync alone cannot reconstruct history. The user must import statements.
- Deposit reconciliation uses `/v1/deposits` as a cross-check, not a source.
- The verified endpoint table lives in `docs/design/strike-csv.md`.
