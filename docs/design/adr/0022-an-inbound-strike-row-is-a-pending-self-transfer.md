# ADR-0022: An inbound Strike row is a `selfTransferIn` left `pending`

- Status: Accepted
- Date: 2026-10-18
- Issues: #159, #30, #32, #33
- Supersedes: the premise of ADR-0015 only — that the Strike CSV emits
  `selfTransferOut` and never `selfTransferIn`, so its candidate set is empty

## Context

`STRIKE_CSV_TRANSACTION_TYPES` was read off the `2026-09` statement, which
contains only `Purchase`, `Deposit` and `Send`. The eight real statements for
`2026-03` to `2026-09` also contain `Receive` and `Credit` rows. Three rows —
two `Receive` and one `Credit`, all `Completed` — came back `unrecognisedType`
and produced no ledger record, so the ledger was short by 144 404 sats.

ADR-0007 decided the outflow direction: a `Send` proves sats moved, not who owns
the other end, so the mapper writes `selfTransferOut` with
`pairingStatus: "pending"` and lets pairing resolve it. An inbound row is the
mirror image. It proves sats arrived, not where from or why, and the file says
nothing about whether the sender is the user or another exchange.

The maintainer's comment on #159 says these inflows are "transactions done from
other exchanges" and that "the user should manually insert a pairing or the
price he bought". That is a statement about how the row is **resolved**, not
about which event type it is: the event must stay unresolved until the user
pairs it or supplies its value.

## Decision

**A `Completed` `Receive` or `Credit` row becomes a `selfTransferIn` with
`pairingStatus: "pending"` and `pairedEventId: null`.** `sats` is
`abs(Amount BTC)`, `txid` is `Transaction Hash` (`null` when the cell is blank),
and the event carries no `amountMinor`, `basisProvenance` or `classification`,
because ADR-0012's `transferEventShape` has no such fields. One rule for the
file: any inbound BTC a Strike statement reports is an inbound transfer,
unresolved until it is paired or valued. Such a row is never `skipped`;
skipping it is the defect #159 fixes.

ADR-0015 is superseded on its premise only. Its Context claims "the only
producer today is the Strike CSV, which emits `selfTransferOut` and never
`selfTransferIn` … the candidate set is empty". The statements falsify that
sentence: the Strike CSV is also a `selfTransferIn` producer, and the eight
statements hold nine outflows and three inflows of real data. Its Decision and
Consequences — `findTransferPairs`, the amount tolerance, the time window and
the `pending → paired`/`unpaired` transition — stay with #33 and are not
triggered by the producer's arrival. ADR-0015 is not edited: the log is
append-only.

### Rejected readings

- **`selfTransferIn` + `pairingStatus: "unpaired"`.** Rejected because it
  asserts a completed counterparty search that never ran, and collides with the
  value `unpairLedgerEvent` writes when a user unlinks a pair. ADR-0007 defines
  `unpaired` as "the search completed with no match"; an import has searched
  nothing.
- **`unknownBasisAcquisition`.** Rejected because pairing links only transfer
  variants, and the one retyping path that exists — `classifyLedgerReceipt`,
  which turns an `unknownBasisAcquisition` into an `acquisition` — never
  produces a transfer variant. An acquisition written here could never pair
  with the other exchange's `selfTransferOut` once that source is supported: its
  unpaired outflow would read as a disposal while this side read as an
  acquisition, double-counting the same coins with no user action able to undo
  it.
- **A sixth union variant.** Rejected as redundant: `pending` already encodes
  "not resolved yet", and ADR-0011 fixes the set at five variants.

### `pending` only, and ADR-0007

An import writes `pending` and never `unpaired`, because it has run no
counterparty search. `unpaired` remains the value `unpairLedgerEvent` writes and
the value #33's heuristic will write when a completed search finds nothing.
ADR-0007 is unamended and this decision adds no writer of `unpaired`.

No union variant is added. ADR-0011's Decision ("the set is fixed") stands; only
its remark that `selfTransferIn` is producer-less is overtaken by this producer.

### The accounting reading, stated for #32

ADR-0007 does not state it, so this record does: an unpaired `selfTransferIn` is
a receipt whose basis this ledger does not know — the glossary's unknown-basis
acquisition — valued from the user-supplied price or from fair-market value on
receipt, and never realising anything. The event's `type` stays
`selfTransferIn`; the acquisition is an accounting reading, not a retyping. #32
owns that arithmetic and the shape it needs — `transferEventShape` carries no
field for a value — and inherits this decision rather than a guess.

## Consequences

- The ledger stops silently losing inbound sats from a Strike statement.
- The imported inflows are real pairing candidates for the statement's outflows
  in the existing pairing panel, which matches an unpaired transfer on
  `pairedEventId === null`; that is how the maintainer's manual pairing is
  reachable.
- Under this reading the classify panel, which serves only
  `unknownBasisAcquisition`, does not apply. Activity renders no fiat amount for
  these rows until #32 values them, and pairing is the only manual resolution
  available today.
- The import report no longer names these rows as unrecognised, so the 144 404
  sats are accounted for rather than merely reported.
