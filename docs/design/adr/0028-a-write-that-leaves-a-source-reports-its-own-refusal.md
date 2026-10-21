# ADR-0028: A write that leaves a source saved reports its own refusal

- Status: Accepted
- Date: 2026-10-21
- Issues: #185, #179, #33
- Narrows: ADR-0024's Decision clause "in one shared message with no
  quota-specific variant", for the one write that lands after part of the change
  is already stored. Every other clause of ADR-0024 stands, including the once-only
  persistence request.

## Context

ADR-0024 requires every failed write a user can reach to report itself at the
control that triggered it, in one shared message, with the restore's four
reason-specific messages as its stated exception. The reason it gives is that
localStorage and IndexedDB fail the same way for the user — the write did not
happen — so a message that varied by *cause* would tell them nothing.

#185 adds a write that breaks that premise. Adding a wallet stores the source
row, stamps its scan and records the derivation and its outputs before the
scan's findings are produced into the ledger (ADR-0026, ADR-0027). When that last
write fails, the wallet exists and is scanned; only its receipts are missing. The
shared copy says the change could not be saved and invites a retry, and here both
halves are false: part of the change was saved, and the retry is refused because
the label is already taken. ADR-0024 exists to keep the app from misstating the
user's data, and applying its shared message to this outcome is the misstatement.

The persistence request is not the problem: it is made as soon as the source and
its chain state are recorded, so a refusal on the ledger write costs nothing that
ADR-0024 asks for.

## Decision

A failed write reports the shared message **when nothing was written**, and its
own message when the change is partly stored and the failure leaves the user in a
state a retry cannot fix. Concretely, `submitWalletDescriptor` returns
`reason: "ledger"` when the wallet and its scan are recorded and the receipt
write fails; the add dialog keeps the wallet, shows the scan results with a
`wallet-receipts-error` alert, and says what is missing — the outputs — rather
than that nothing was saved.

This is an outcome distinction, not a cause distinction: the refusal says which
of the change's parts exist, and does not distinguish a full quota from a blocked
origin, which is what ADR-0024's "no quota-specific variant" forbids. The
recovery is a later scan of the same wallet (#186), which the copy does not
promise from this control.

## Consequences

- The add control carries two storage messages: the shared `storageRefusal()` for
  every failure that wrote nothing, and `Sources.wallet.receiptsError` for the
  receipt write that follows a recorded source and scan.
- A wallet whose receipts failed keeps its source, descriptor and chain state, so
  the ledger entries can be produced by a later scan rather than re-adding the
  wallet. ADR-0023 D3 continues to refuse removing a source that owns events.
- `docs/design/field-lists/sources.md` states the refusal and what the screen
  shows; this record states the rule behind it.
- A future write that can fail after part of a change is stored follows this
  record rather than re-arguing ADR-0024's shared message: name which part
  survived, and fix the retry the copy invites.
