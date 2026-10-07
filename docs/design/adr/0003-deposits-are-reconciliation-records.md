# ADR-0003: A Strike deposit is a reconciliation record, not a ledger event

- Status: Accepted
- Date: 2026-10-07
- Issues: #30, #64

## Context

A `Deposit` row funds a Strike account with fiat. It is not a Bitcoin
acquisition, and only a `Purchase` carries a cost basis. Modelling a deposit as
an event would create sats with no provenance, or a fabricated zero basis.

Deposits still matter: they are the flows that reconcile the account against the
exchange's own deposit list.

## Decision

`Deposit` rows parse into `StrikeCsvDeposit` reconciliation records, never
`LedgerEvent`. The import report counts them as imported rows.

## Consequences

- The ledger never fabricates a zero-basis acquisition from a deposit.
- Reconciling deposit records against `/v1/deposits` is #31 work, because it
  needs persistence to store the exchange-side ids.
- Deposit records are not lot-relevant and never reach the accounting engine.
