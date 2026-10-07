# ADR-0007: A Send's final classification is deferred to transfer pairing

- Status: Accepted
- Date: 2026-10-07
- Issues: #30, #33, #32

## Context

A Strike `Send` row proves that sats left the account on-chain. It does not say
whether the destination is owned by the user. The two readings are opposites:

- sent to the user's own wallet: a self-transfer, not taxable, basis moves;
- sent to a third party: a disposal, taxable, lots consumed.

Only a wallet scan can tell them apart. The parser previously wrote
`type: "selfTransferOut"` at import time and left `pairedEventId: null`, which
cannot distinguish "no scan has run yet" from "the scan ran and matched
nothing". It also set `basisProvenance: "unknown"` on a send, which is
meaningless: provenance describes an acquisition's basis, and a send
establishes none.

## Decision

The Strike mapper keeps `type: "selfTransferOut"` and adds
`pairingStatus: "pending" | "paired" | "unpaired"`.

- `pending`: no counterparty search has completed; the event is provisional.
- `paired`: it matched a `selfTransferIn`; it moves lots and does not realise.
- `unpaired`: the search completed with no match; the accounting engine treats
  it as a disposal/withdrawal.

`basisProvenance` is not meaningful on a send and must not surface as an
unknown-basis warning. The field is added when the discriminated union
(ADR-0005) lands.

## Consequences

- Transfer pairing (#33) owns the `pending` -> `paired`/`unpaired` transition.
- Persistence (#31) must store the status so a later import cannot silently
  re-decide a pairing.
- The accounting engine (#32) treats `unpaired` as a disposal.
- Supersedes the "Send -> selfTransferOut is a guess" note in
  `docs/design/strike-csv.md`.
