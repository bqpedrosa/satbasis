# Coinbase CSV — column contract and ledger mapping

Owner: #241. Decision record: ADR-0035. Mirrors
[`strike-csv.md`](strike-csv.md), which is the source of the column, amount,
time, report and "never dropped silently" conventions this file inherits.
Implementation: `packages/core/src/coinbase-csv`. Fixtures:
`packages/core/src/fixtures/coinbase-csv.ts`.

## Source

Coinbase account statement — "Transactions" — exported as CSV from the
dashboard for a date range, one file per range.

## File contract

Comma separated, UTF-8, `\r\n` or `\n`, quoted fields with `""` escaping. The
header row is **not** the first row: the export prepends a blank line, a
`Transactions` row and a `User,<name>,<user id>` row.

```text
(blank)
Transactions
User,<name>,<user id>
ID,Timestamp,Transaction Type,Asset,Quantity Transacted,Price Currency,
Price at Transaction,Subtotal,Total (inclusive of fees and/or spread),
Fees and/or Spread,Notes,Sender Address,Recipient Address
```

## Columns the mapper reads

| Column | Fills |
| --- | --- |
| `ID` | `externalId`, and the event id through `makeLedgerEventId("coinbase-csv", ID)` |
| `Timestamp` | `occurredAt` |
| `Transaction Type` | `type` (see the mapping below) |
| `Asset` | a guard: anything but `BTC` is an `unrecognisedAsset` row |
| `Quantity Transacted` | `sats` = `abs(Quantity Transacted)` |
| `Price Currency` | `settlementCurrency`, subject to the export-currency rule |
| `Total (inclusive of fees and/or spread)` | `amountMinor` on `Buy`, `Sell` and `Advanced Trade Sell` |
| `Notes` | `description` |

## Columns the mapper does not read

| Column | Why not |
| --- | --- |
| `Subtotal` | `Total` is the amount actually paid, including the fee and spread; `Subtotal` is not the recorded basis |
| `Price at Transaction` | The exchange's own unit price; the ledger records what was paid, not a derived rate |
| `Fees and/or Spread` | Already inside `Total`; reading it into `feeSats` would invent a sats fee (ADR-0033) |
| `Sender Address` | The dialect's own counterparty string has no field; `counterparty` stays `null` (ADR-0012) |
| `Recipient Address` | Same |

## Fields left `null`

| Field | Why |
| --- | --- |
| `feeSats` | The dialect has no sats-fee column, and the fiat fee is inside the recorded basis (ADR-0027: the producer never invents a fee) |
| `txid` | The dialect has no transaction-hash column |
| `note` | No column; `note` is a local-owned field (ADR-0014) |
| `counterparty` | No column |

`Notes` fills `description`, trimmed; a blank `Notes` cell yields
`description: null`. That is symmetric with Strike's `Description` column.

## The export's currency

The first `BTC` row carrying a non-blank `Price Currency` fixes the export's
currency; every row is compared with it and every event's `settlementCurrency`
is that currency.

- A row whose `Asset` is not `BTC` is `unrecognisedAsset`.
- A row whose `Price Currency` is blank — including one before the currency is
  fixed — is `unrecognisedCurrency`.
- A row whose `Price Currency` differs from the export's is
  `unrecognisedCurrency`.
- Neither produces an event. An export in which no `BTC` row carries a
  non-blank `Price Currency` produces no events, and every body row is
  unrecognised.

The currency is never defaulted, guessed from the symbol printed in `Total`, or
taken from the preference.

## Parsing rules

- **Amounts.** `Quantity Transacted` is a BTC decimal parsed to integer sats
  (8 decimals, no binary floating point). A missing or unreadable cell is
  `missingAmount` or `invalidAmount`, never `sats: 0`.
- **`Total`.** The currency symbol and grouping separators are stripped, then
  the value is rounded **half-up, away from zero**, to the settlement currency's
  minor unit, in integer arithmetic. Never `Math.round(amount * 100)`. A tie is
  reachable because the dialect prints five decimals: `€1.00572` → `101` and
  `€1.005` → `101`. A missing or unreadable `Total` on a `Buy` or
  `Sell` or `Advanced Trade Sell` is `missingAmount` or `invalidAmount`.
- **Time.** `YYYY-MM-DD HH:MM:SS UTC` and a stamp carrying a numeric offset
  (`2025-01-08 10:00:00 +00:00`) both become the same epoch milliseconds. The
  stamp is never read in the host's local time. An unreadable stamp is an
  `invalidDate` row, never an event at epoch 0.
- **Status.** The dialect has no status column, so no row is `skipped` for an
  unfinished status, and a missing or unreadable `ID` is `missingTransactionId`.
- **Unrecognised rows** are never dropped silently: each gets a
  `CsvImportUnrecognisedRow` with a line number, the raw text and a reason, and
  its reason code decides its class — `unrecognisedAsset` is out of scope (the
  row holds no bitcoin, so it is reported as skipped) and every other code is
  not read (ADR-0045).

## Mapping to `LedgerEvent`

| `Transaction Type` | `type` | `amountMinor` | `sats` | `basisProvenance` | `pairingStatus` |
| --- | --- | --- | --- | --- | --- |
| `Buy`, `Advanced Trade Buy` | `acquisition` | `Total` in minor units | `abs(Quantity Transacted)` | `recorded` | — |
| `Advanced Trade Sell`, `Sell` | `disposal` | `Total` in minor units | `abs(Quantity Transacted)` | `recorded` | — |
| `Send` | `selfTransferOut` | — | `abs(Quantity Transacted)` | — | `pending` |
| `Receive` | `selfTransferIn` | — | `abs(Quantity Transacted)` | — | `pending` |
| anything else | — not a ledger event — | | | | |

A transfer variant carries no `amountMinor` or `basisProvenance` (ADR-0012) and
starts `pending`, because the export does not say who the other side is
(ADR-0007). An inbound row is the mirror of a `Send`: any inbound BTC a
statement reports is an inbound transfer, unresolved until it is paired or
valued (ADR-0022). A `Send` and a `Receive` for the same sats are candidates in
the existing pairing panel; `Receive` rows have no classify action.

A `disposal` writes `basisProvenance: "recorded"`: the export records the
consideration it received (ADR-0035).

The import writes no `deposits` row: the dialect has no fiat-deposit type, and a
deposit is a reconciliation record, not a ledger event (ADR-0003).

## Identity

`makeLedgerEventId(namespace, externalId)` = first 32 hex chars of
`sha256("<namespace>:<externalId>")`. The namespace is the dedicated value
`"coinbase-csv"` (ADR-0035, ADR-0027's `LEDGER_EVENT_ID_NAMESPACE` in its
§Identity widened). It is not a source kind, so renaming a kind cannot change a
stored event's id (ADR-0023).

## Import report

`CsvImportReport` counts rows:

- `imported` — rows applied as ledger events. A single-file parse writes no
  deposits, so `imported` equals the event count.
- `skipped` — `0`: the dialect has no status column.
- `updated` / `duplicated` — `0` from a single-file parse; the merge against the
  existing log computes them (ADR-0014).
- `unrecognisedRows` — every declared row that produced no event, with a reason
  code, in one array whose entries are told apart by that code:
  - **out of scope** — `unrecognisedAsset`. The row holds no bitcoin, so the
    dialect reads nothing from it; the card counts the class from these rows and
    reports them as skipped (ADR-0045, ADR-0046).
  - **not read** — `missingTransactionId`, `invalidDate`, `unrecognisedCurrency`,
    `unrecognisedType`, `missingAmount`, `invalidAmount`, or
    `unrecognisedColumns` when no header row could be found. The row may carry
    bitcoin and was declined or could not be parsed, so its basis is missing.

For a file whose header resolves, the counts partition the non-blank body rows:
`imported + updated + skipped + duplicated + unrecognisedRows.length` is the
number of body rows, with the `unrecognisedRows` split between the two classes.

## Unknowns

- No sample with a fee and spread printed separately from the total, a
  non-EUR export, or an asset other than BTC. Those branches are implemented
  (the first is simply not read) and unverified.
- Whether one export can span more than one settlement currency. The dialect
  prints a currency per row, so the reader refuses a mixed file rather than
  restating it.
- Which `Transaction Type` values the mapping table's "anything else" row covers,
  and what they cost. Eight row types fall outside the table and none is mapped:
  `Convert`, `Staking Income`, `Rewards Income`, `Coinbase Earn`,
  `Learning Rewards`, `Asset Migration`, `Pro Withdrawal` and `Pro Deposit`.
  They are instances of a rule rather than a vocabulary the dialect knows: six
  keys (`buy`, `advanced trade buy`, `send`, `receive`, `sell`,
  `advanced trade sell`) are mapped and `mapType` answers `null` for every
  other type (`COINBASE_EVENT_TYPES` at
  `packages/core/src/coinbase-csv/parse-coinbase-csv.ts:55-62`, `mapType` at
  `:209-217`), which `mapRow` returns as `unrecognisedType` with no event
  (`:249`). No event means no basis in the log: where the same sats arrive by
  another route — a `Receive` row or a wallet output — the log holds a lot with
  no recorded basis, valued at read as the derived estimate and never written
  (ADR-0034), and where they arrive by no other route the holdings are short by
  them; the types that can be a disposal (`Convert`, `Pro Withdrawal`) lose
  their proceeds as well, so both sides of that movement are absent. The gap is
  standing, not pending: a mapping is stated from an observed export rather than
  inferred from a fixture (ADR-0035), the export this dialect was built from
  (#241) carries none of the eight, the account behind it will produce no
  further statement, and #270, which asked to read them, was closed
  `NOT_PLANNED` on 2026-12-04. An unmapped type on a `BTC` row is
  `unrecognisedType`, classed `notRead`, and is never the `unrecognisedAsset`
  row: that one holds no bitcoin, is `outOfScope`, and is reported as skipped
  (`CSV_IMPORT_ROW_REASONS` and `CSV_IMPORT_ROW_CLASS_BY_REASON` at
  `packages/core/src/contract/index.ts:303-334`), so an unmapped type is not
  called skipped or out of scope today. The answer a change that maps one takes
  is decided: a type mapped as ignored joins `outOfScope` rather than a third
  `CsvImportRowClass`, and that change owes a reason code in
  `CSV_IMPORT_ROW_REASONS`, its class in `CSV_IMPORT_ROW_CLASS_BY_REASON`, a
  `Sources.report.reasons.<code>` message beside the existing per-reason copy
  (`apps/web/messages/en.json:513-522`), a widened `Sources.report.outOfScope`
  summary — an `Asset Migration` row does hold bitcoin, so "no bitcoin in it" is
  false for it (`:506`) — and the widening of ADR-0045's meaning sentence that
  `unrecognisedAsset` alone is `outOfScope`; `CsvImportReport` gains no field for
  it, because the class is derived from the rows and not stored
  (`packages/core/src/contract/index.ts:348-355`; ADR-0046).
