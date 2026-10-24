# ADR-0035: A Coinbase export imports with a recorded, fee-inclusive basis

- Status: Accepted
- Date: 2026-10-23
- Issues: #241
- Reads: ADR-0001 (one tokenizer), ADR-0003 (a deposit is a reconciliation
  record), ADR-0007 (`pending` is provisional), ADR-0008 (one exchange package,
  re-evaluated), ADR-0012 (variant fields), ADR-0014 (external id and re-import
  merge), ADR-0022 (an inbound exchange row is a `pending` `selfTransferIn`),
  ADR-0023 (a source is an account; identity never travels through a kind),
  ADR-0027 (the receipt pass, the namespace its §Identity fixes, and "the
  producer never invents a fee"), ADR-0032 (a statement import runs each
  wallet's receipt pass), ADR-0033 (lots are read from the event log),
  ADR-0034 (the stack is valued in floor minor units)
- Narrows: nothing
- Supersedes: none

## Context

The only exchange dialect the ledger reads is Strike's statement
(`packages/core/src/strike-csv/`), so a stack acquired anywhere else has no
recorded basis and `resolveEstimatedBasis` reports it as estimated (ADR-0033,
ADR-0034). #241 adds the second dialect: the Coinbase transaction-history
export. It differs from the Strike statement in three ways that the Strike
reader cannot survive — the header is not the first row, the fiat amount is
printed with a currency symbol and more than two decimals, and the currency is
a per-row column rather than a header convention — so it needs its own mapper
and its own decisions.

ADR-0008 said to re-evaluate the packaging question when a non-Strike exchange
lands and its dependencies would not belong in core. The Coinbase export needs
the tokenizer, `zod` and `@noble/hashes` that core already holds, so the
re-evaluation's outcome is **no `packages/exchange` is created** and the mapper
lives in `packages/core/src/coinbase-csv/`, behind `csv/parse-csv.ts` and
exported through `@zk-sats/core`.

The maintainer answered the six spec gaps this dialect raised on 2026-10-23.
This record is the answer, and #241 implements it.

## Decision

### The `Receive` row follows ADR-0022; this record does not narrow it

A `Receive` row becomes a `selfTransferIn` with `pairingStatus: "pending"` and
`pairedEventId: null`, carrying no `amountMinor`, no `basisProvenance` and no
`classification`, exactly as ADR-0022 decides for an inbound exchange row. The
`unknownBasisAcquisition` reading — `amountMinor: null`,
`basisProvenance: "unknown"` — is the one ADR-0022 rejected, and it is rejected
here for the same reason: pairing links transfer variants only, and
`classifyLedgerReceipt` turns an `unknownBasisAcquisition` into an acquisition,
never a transfer. A Strike `Send` matched by a Coinbase `Receive` would read as
a disposal on one side and an acquisition on the other, double-counting the
same coins with no user action able to undo it.

This is compliance with ADR-0022, not a departure from it, so **no supersession
is recorded** and ADR-0022's own clauses stand unamended. Issue #241's AC 3
wording is corrected to this mapping rather than the record being narrowed to
AC 3.

A `Send` plus a `Receive` for the same sats is therefore a pairable pair in the
existing pairing panel, which lists unpaired transfers as candidates
(`pairedEventId === null`). The classify panel serves only
`unknownBasisAcquisition`, so it does not apply to these rows: **pairing is
their only manual resolution**, as ADR-0022's Consequences state.

An unpaired `selfTransferIn` is an unknown-basis acquisition in **accounting**
terms only (ADR-0022, "The accounting reading"). ADR-0033 opens a null-basis
lot for it, ADR-0034 reports it as estimated when a usable price point exists
and unknown otherwise, and the event's `type` never changes.

### The row mapping

`Buy` and `Advanced Trade Buy` become `acquisition`; `Advanced Trade Sell`
becomes `disposal`; `Send` becomes `selfTransferOut`; `Receive` becomes
`selfTransferIn`. Any other type, any row whose `Asset` is not `BTC`, and any
row whose `Price Currency` is blank or differs from the export's is an
`unrecognisedRows` entry with a reason code and produces no event.

| Coinbase `Transaction Type` | `LedgerEvent.type` | `amountMinor` | `sats` | `basisProvenance` | `pairingStatus` |
| --- | --- | --- | --- | --- | --- |
| `Buy`, `Advanced Trade Buy` | `acquisition` | fee-inclusive `Total` | `abs(Quantity Transacted)` | `recorded` | — |
| `Advanced Trade Sell` | `disposal` | fee-inclusive `Total` | `abs(Quantity Transacted)` | `recorded` | — |
| `Send` | `selfTransferOut` | — | `abs(Quantity Transacted)` | — | `pending` |
| `Receive` | `selfTransferIn` | — | `abs(Quantity Transacted)` | — | `pending` |

A disposal's `basisProvenance` is `"recorded"` because the export records the
consideration it received. The rule is stated here rather than inferred from a
fixture.

### The export's currency

The first `BTC` row carrying a non-blank `Price Currency` fixes the export's
currency; every row is compared with it and every event's `settlementCurrency`
is that currency. A row whose `Asset` is not `BTC` is `unrecognisedAsset`; a
row whose `Price Currency` is blank, or differs from the export's, is
`unrecognisedCurrency`. Neither produces an event, and `unrecognisedType` is
never reused for either fault.

The currency is never defaulted, guessed from the symbol printed in `Total`, or
taken from the preference. An export in which no `BTC` row carries a non-blank
`Price Currency` produces no events, with every body row unrecognised.

### The fee treatment, and what it does not assert

Coinbase's `Total (inclusive of fees and/or spread)` is the column that carries
this dialect's recorded basis: the `Fees and/or Spread` column is inside it, not
read into any field. `feeSats` is `null`, because the dialect has no sats-fee
column (ADR-0027: the producer never invents a fee; ADR-0033: a sats fee is a
disposal).

Strike's recorded basis is a different column: `Amount <CUR>`. The Strike mapper
does not read a populated `Fee <CUR>`, and that branch is **implemented but
unverified** — no statement that populates it has been seen
(`docs/design/strike-csv.md` §Unknowns).

This record names both columns and asserts **no equivalence** between the two
mappers. That both record a fee-inclusive amount paid as the basis is a decision
taken for each dialect on its own evidence, not an observed agreement between
them.

### Rounding

`Total` is parsed by stripping the currency symbol and the grouping separators,
then rounding half-up, away from zero, to the settlement currency's minor unit,
in integer arithmetic — never `Math.round(amount * 100)`. A tie is reachable
because the dialect prints five decimals: `€1.00572` becomes `101` and `€1.005`
becomes `101`.

### `description`, and the fields left `null`

`Notes` fills `description`, trimmed, `null` when the cell is blank — symmetric
with Strike's `Description` column. `txid` stays `null`: the dialect has no hash
column. `feeSats` stays `null` as above. `note` and `counterparty` stay `null`
because the dialect has no column for either. Nothing is invented from an
address column.

### The header scan

The export prepends a blank line, a `Transactions` row and a `User,…` row before
its header, so the mapper locates the header row by its cells — `ID`,
`Timestamp`, `Transaction Type`, `Asset`, `Quantity Transacted`,
`Price Currency` and `Total (inclusive of fees and/or spread)` — and reads only
the rows after it. The preamble is not reported as unrecognised. When no row
satisfies the header test, every non-blank row is an `unrecognisedColumns` entry
with its line number, so an unreadable file is never a silently empty import.

### Identity, and the account

`LEDGER_EVENT_ID_NAMESPACE` gains `coinbaseCsv: "coinbase-csv"`, keyed on the
export's own `ID` (ADR-0014), beside the `strikeCsv` and `wallet` namespaces
ADR-0027 fixes in its §Identity, and two wallets over one descriptor. The same
external id imported as a Strike row and as a Coinbase row computes two
different ids: identity never travels through a source kind (ADR-0023).

`SOURCE_KINDS` gains `coinbase` (ADR-0023 D1 widened). A Coinbase statement
intake addresses an existing `coinbase` account or creates one; importing a
later export adds no `sources` row, and a row whose id another account already
holds is counted `duplicated` and writes nothing (ADR-0023 R1). Neither value is
derived from the other: the kind names the account, the namespace names the
identity.

No statement record is created: #162's per-statement record stays deferred.

### The import runs each wallet's receipt pass

ADR-0032's trigger is a statement import — its Decision names the Strike import
because that was the only one. This record extends the same trigger to the
Coinbase import, with ADR-0032's constraints unchanged: the pass runs after the
merge, sequentially, one wallet at a time, with one `now` and one
`settlementCurrency` for the batch, and a failed wallet reports the import's own
refusal (ADR-0028) rather than the shared storage message.

### No deposits

A Coinbase export has no fiat-deposit type, so the import writes no `deposits`
row. A deposit is a reconciliation record, not a ledger event (ADR-0003).

## Consequences

- An imported `acquisition` carries a recorded basis, so a stack acquired on
  Coinbase stops being counted in `estimatedBasisMinor` and starts being counted
  in `knownBasisMinor` (ADR-0033, ADR-0034).
- An imported `Send` is a receipt-pass candidate, so a Coinbase withdrawal can
  be paired with a stored wallet output in the same import (ADR-0027,
  ADR-0032).
- An imported `Receive` opens a null-basis lot until it is paired or valued; the
  Home card reports it as estimated or unknown per ADR-0034, not as a retyped
  event.
- The Sources screen offers a Coinbase statements intake beside the two Strike
  intakes, with its own account scope and its own receipts-failure copy.
- `CsvImportRowReason` gains `unrecognisedAsset` and
  `unrecognisedCurrency`, and both are translated.
- The export is the record of record; the Coinbase API — including CDP-key
  signing and a JWT per request — stays out of scope (ADR-0002, #241).

## Rejected alternatives

- **`Receive` → `unknownBasisAcquisition`.** ADR-0022's rejected reading:
  pairing links transfer variants only, so the coins could never resolve against
  the other side's `selfTransferOut` and would be double-counted.
- **A dialect registry or a `packages/exchange` package.** There are two
  dialects; a registry has nothing to generalise over, and ADR-0008's
  re-evaluation finds the Coinbase dependencies already inside core.
- **Reading `Subtotal`, `Price at Transaction`, `Fees and/or Spread` or the
  address columns.** None of them is the recorded basis, and two of them would
  invent a fee or a counterparty the ledger has no column for.
- **Defaulting a blank `Price Currency` to the export's, or to the default
  preference.** A guessed currency is a wrong basis, and it would be silent.
- **Reusing `unrecognisedType` for an asset or currency fault.** The reason code
  is the only thing that tells a user which column to look at.
