# ADR-0015: The transfer-pairing heuristic is deferred to #33

- Status: Accepted
- Date: 2026-10-07
- Issues: #30, #32, #33

## Context

#30 asks for a deterministic pairing heuristic: match a `selfTransferOut` to a
single unconsumed counterparty within an amount tolerance net of fees and a time
window, overridable by hand, with an unmatched transfer representable. ADR-0007
assigns the `pending` to `paired`/`unpaired` transition to transfer pairing
(#33).

The only producer today is the Strike CSV, which emits `selfTransferOut` and
never `selfTransferIn`; a `selfTransferIn` comes from a wallet scan, which does
not exist yet. On the real 30-event statement the candidate set is empty, so the
heuristic can only be exercised against a fixture, and its tolerance and window
have no data to calibrate against. `"unpaired"` has no writer anywhere, and #32
treats an unpaired `selfTransferOut` as a disposal, so that accounting path is
unreachable until #33 lands.

## Decision

Do not build the pairing heuristic in #30. Keep the pure manual operations that
already exist, `pairLedgerEvents` and `unpairLedgerEvent`, which make a pairing
representable and overridable.

The heuristic lands with #33, when a `selfTransferIn` producer exists. Its shape
is a pure `findTransferPairs(events, { windowMs, toleranceSats })` returning
pairing decisions that `pairLedgerEvents` applies: an ambiguous candidate set
leaves the outflow `pending`, and a completed search with no match writes
`unpaired`. Those parameters are provisional until #33 has real data.

## Consequences

- #30's representable-and-overridable requirement is met by the manual
  operations alone.
- #32 must not rely on `unpaired` being produced until #33 writes it.
- ADR-0007 remains the decision of record: this ADR only fixes who implements
  the transition, not whether it exists.
