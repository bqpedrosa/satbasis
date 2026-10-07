# ADR-0010: Drop `withdrawal` and `fee` from the ledger event taxonomy

- Status: Accepted
- Date: 2026-10-07
- Issues: #30

## Context

#30 lists seven `LedgerEvent` types. Only two have a producer: the Strike CSV
emits `acquisition` for a `Purchase` and `selfTransferOut` for a `Send`. Two of
the unproduced types are not merely aspirational, they are undefined:

- `withdrawal` had no meaning distinct from `disposal` (a confirmed taxable
  outflow) or `selfTransferOut` (a provisional outflow). ADR-0007 leaned on it
  with the phrase "disposal/withdrawal", which is not a definition.
- `fee` already exists as a field on every event (`feeSats`), and #30 itself says
  a network fee in sats *is a disposal* of that amount. A peer event type would
  be a second representation of the same fact.

## Decision

- Remove `withdrawal` from the taxonomy. An outflow is either a
  `selfTransferOut` or, once its destination is confirmed external, a
  `disposal`. ADR-0007's `pairingStatus: "unpaired"` is interpreted by the
  accounting engine as a disposal; the event is not retyped.
- Remove `fee` from the taxonomy. Fees are amounts on the event that incurred
  them: `feeSats` today, and a fiat fee field when a source populates one. A
  sats fee is accounted as a disposal of that amount, with no separate log
  entry.
- The taxonomy is therefore `acquisition`, `disposal`, `selfTransferOut`,
  `selfTransferIn`, `unknownBasisAcquisition`.

## Consequences

- #30's taxonomy list and acceptance criteria must be updated from seven types
  to these five.
- The union (ADR-0005) has five variants, not seven.
- The core constants still name `withdrawal` and `fee` until #30 implements the
  union; the decision is recorded here so they are not reintroduced.
- A future source that needs a third outflow state adds a variant then, with a
  producer and a sample, rather than reviving `withdrawal` pre-emptively.
