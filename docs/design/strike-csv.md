# Strike CSV — column contract and ledger mapping

Owner: #30 (domain model and ingestion). Consumed by #43 (contract consolidation).
Implementation: `packages/core/src/strike-csv`. Fixtures: `packages/core/src/fixtures/strike-csv.ts`.

## Why the CSV is the ledger

The public Strike API cannot list purchases or sends. Verified against a live
read-only key with every permission the dashboard offers:

| Endpoint | Result |
| --- | --- |
| `GET /v1/balances` | 200 — current balances |
| `GET /v1/deposits` | 200 — fiat deposits (ids match the statement) |
| `GET /v1/rates/ticker` | 200 — BTC pairs |
| `GET /v1/payouts`, `/invoices`, `/receive-requests`, `/payout-originators` | 200 — empty for this account |
| `GET /v1/events` | 200 — webhook delivery records, not movements |
| `GET /v1/payments`, `/transactions`, `/currency-exchanges`, `/activities`, `/ledger`, `/statement` | 404 — no such route |

A statement row's `Transaction ID` does not resolve on `/v1/payments/{id}`
(404). Of the statement's rows, `Deposit` 6/6 were found in `/v1/deposits`;
`Purchase` 0/30 and `Send` 0/1 were found anywhere. The dashboard reads from a
private backend that the public API does not expose.

Consequence: **the monthly statement is the only complete record of the
ledger.** The API is enrichment — current balance, deposits and rates.

## Source

Strike dashboard account statement, exported once per month, one file per month.
Sample: `2026-09 Account Statement.csv`.

## File contract

Comma separated, UTF-8, optional BOM, `\r\n` or `\n`, quoted fields with `""`
escaping. The documented dialect carries eleven columns, in this order:

| Column | Meaning |
| --- | --- |
| `Transaction ID` | Stable source id (UUID). The dedup key. |
| `Time (UTC)` | `MMM DD YYYY HH:mm:ss`, UTC — e.g. `Sep 01 2026 09:15:20`. |
| `Status` | `Completed`, `Pending`, `Failed`, … |
| `Transaction Type` | `Purchase`, `Deposit`, `Send`, `Receive`, `Credit`. |
| `Amount EUR` | Settlement-currency amount. The currency in the header is detected, not hardcoded. |
| `Fee EUR` | Settlement-currency fee. Blank in the sample. |
| `Amount BTC` | Bitcoin amount. Negative for an outflow. |
| `Fee BTC` | Bitcoin fee. Blank in the sample. |
| `Description` | Source's own text. May contain a comma and be quoted. |
| `Exchange Rate` | BTC price in the settlement currency at the time. |
| `Transaction Hash` | On-chain transaction id for a `Send` and a `Receive`. Blank for `Purchase`, `Deposit` and `Credit`. |

The fiat column is named `Amount <CUR>`; `<CUR>` is read from the header, so a
`USD` or `GBP` statement parses with no code change.

### Current dialect

Strike's current export carries twelve columns. `Reference` and
`Date & Time (UTC)` resolve as `Transaction ID` and `Time (UTC)` respectively,
and there is no `Status` column:

| Column | Meaning |
| --- | --- |
| `Reference` | Stable source id. The dedup key, exactly as `Transaction ID`. |
| `Date & Time (UTC)` | `MMM DD YYYY HH:mm:ss`, UTC — the same shape as `Time (UTC)`. The shape observed in the current sample's first data row, digits masked, is `Mar 99 9999 99:99:99`. |
| `Transaction Type` | `Purchase`, `Deposit`, `Send`, `Receive` in the sample. |
| `Amount EUR` | Settlement-currency amount; the currency is detected as in the documented dialect. |
| `Fee EUR` | Settlement-currency fee. Not read. |
| `Amount BTC` | Bitcoin amount. Negative for an outflow. |
| `Fee BTC` | Bitcoin fee. |
| `BTC Price` | BTC price in the settlement currency at the time. Not read; it replaces `Exchange Rate`. |
| `Destination` | Not read. |
| `Description` | Source's own text. May contain a comma and be quoted. |
| `Transaction Hash` | On-chain transaction id for a `Send` and a `Receive`. |
| `Note` | Not read. |

The remaining columns map exactly as the documented dialect's do, so both
header sets produce the same `LedgerEvent` and `StrikeCsvDeposit` shapes.
Columns are resolved by header name, not position, and the documented name
wins when both dialects' names for a column are present.

## Parsing rules

- **Signs.** Purchase: negative fiat, positive BTC. Send: negative BTC, blank
  fiat. Receive: positive BTC, blank fiat. Credit: positive BTC, with blank
  fiat and blank hash. Deposit: positive fiat.
- **Amounts** are parsed as decimal strings to integer minor units (fiat to 2
  decimals, BTC to 8 sats) — no binary floating point.
- **Time** is parsed as UTC from `Time (UTC)` or `Date & Time (UTC)`; both
  carry `MMM DD YYYY HH:mm:ss`. `Date.parse` is not used because it would read
  the stamp in the host's local time.
- **Status.** When a `Status` column is present, only `Completed` rows become
  events. `Pending`, `Failed` and any other status is counted as `skipped`.
  When the column is absent — the current dialect — every row counts as
  completed, because that export carries settled transactions only.
- **Unreadable rows** are never dropped silently: each gets a
  `CsvImportUnrecognisedRow` with a line number, the raw text and a reason.

## Tokenizer

Tokenising is delegated to `papaparse` (MIT, zero runtime dependencies) behind
`packages/core/src/csv/parse-csv.ts`, which strips a BOM and calls `Papa.parse`
with `header: false`, `dynamicTyping: false` and `skipEmptyLines: false`. The
wrapper is the only file that imports the library, so `core`'s public surface
stays dependency-free and the choice is reversible.

A library is used because more exchanges are coming and each ships its own CSV
dialect (delimiter, quoting, line endings). Re-verifying a hand-rolled tokenizer
per dialect is the costlier option. `d3-dsv` was rejected because it pulls
`iconv-lite` and `commander` (Node built-ins); `csv-parse` is Node-first.

The tokenizer parses text, not bytes. A statement exported as UTF-16 or Latin-1
must be decoded with `TextDecoder` before it reaches the wrapper. The current
CSV dialects (Strike and Coinbase) are parsed as UTF-8 text; non-UTF-8 decoding
remains unhandled.

## Mapping to `LedgerEvent`

| CSV type | `LedgerEvent.type` | `amountMinor` | `sats` | `basisProvenance` | `pairingStatus` | `txid` |
| --- | --- | --- | --- | --- | --- | --- |
| `Purchase` | `acquisition` | `abs(Amount <CUR>)` | `abs(Amount BTC)` | `recorded` | — | `null` |
| `Send` | `selfTransferOut` | — | `abs(Amount BTC)` | — | `pending` | `Transaction Hash` |
| `Receive` | `selfTransferIn` | — | `abs(Amount BTC)` | — | `pending` | `Transaction Hash` |
| `Credit` | `selfTransferIn` | — | `abs(Amount BTC)` | — | `pending` | `null` (blank cell) |
| `Deposit` | — not a ledger event — | | | | | |

A transfer variant carries no `amountMinor` or `basisProvenance` (ADR-0012),
and its `pairingStatus` starts `pending` because the statement does not say who
the other side is (ADR-0007). An incoming row is the mirror of a `Send`: any
inbound BTC the statement reports is an inbound transfer, unresolved until it is
paired or valued (ADR-0022).

A `Deposit` becomes a `StrikeCsvDeposit` (a reconciliation record), not an
event: funding an account with fiat is not a Bitcoin acquisition, and only the
`Purchase` carries cost basis.

Event identity follows #30: `makeLedgerEventId(namespace, transactionId)` =
first 32 hex chars of `sha256("strike-csv:<transactionId>")`. The namespace is a
dedicated event-id-namespace value fixed at `"strike-csv"` forever (ADR-0023);
it is not a source kind, so renaming a kind cannot change a stored event's id.

## Import report

`CsvImportReport` counts rows, not events, and each report describes one file:

- `imported` — rows applied: the ledger events the merge added plus the
  deposits this import newly stored (ADR-0003). A duplicate adds nothing to it.
- `skipped` — recognised rows not applied (unfinished status). This is the
  parser's count (ADR-0014): a row is read into a deposit record only once its
  status is completed, so an unfinished `Deposit` row is skipped here and never
  reaches the store.
- `updated` — the merge's count over stored events (ADR-0014); a re-sent
  deposit never increments it.
- `duplicated` — the merge's no-change count over stored events (ADR-0014)
  **plus** the deposits already held in the deposits store (ADR-0016).
- `unrecognisedRows` — rows that could not be read, with a reason code. None of
  them is out of scope: this dialect emits no `unrecognisedAsset` row (ADR-0045),
  so no row it reads is reported as skipped for holding no bitcoin, and the card
  derives that class from the rows it renders (ADR-0046).

The numbers a user sees are not the parser's: the import replaces `imported`,
`updated` and `duplicated` after the merge and keeps the parser's `skipped` and
`unrecognisedRows`.

A completed `Deposit` whose `transactionId` is already stored is counted
`duplicated` — not `skipped` and not `updated` — and the import writes nothing
for that row. The stored record is kept whole: its `occurredAt`,
`settlementCurrency` and `amountMinor` keep the values first stored, because a
deposit is not field-merged the way an event is (ADR-0014's merge is
events-only) and the store holds one record per `transactionId`. Identity is
not account-scoped (ADR-0023 §D2), so importing a statement into a second
`strike` account adds no record for an already-stored deposit: the record
written first stands. The same file's other rows are still written, and
`Source.lastSyncedAt` still advances to the submission's `now`.

`duplicated` is a per-file figure. A row an earlier file of the same
submission already stored is already in the store when the later file is
merged, so the later report counts it `duplicated` while the earlier one did
not.

A deposit carries no account or statement field, so what a re-import cannot
move is the stored record itself. Per-statement attribution is not recorded
here, and is deferred to #162.

## Contract additions handed to #30

- **`LedgerEvent.txid: string | null`** — new. A `Send` carries its on-chain
  transaction hash, and transfer pairing (#30/#33) matches it against wallet
  UTXOs. There was no field to hold it, so the value used to be dropped.
- `StrikeCsvDeposit`, `StrikeCsvParseResult`, `StrikeCsvTransactionType`,
  `STRIKE_CSV_TRANSACTION_TYPES`.
- `CsvImportRowReason` gained `missingTransactionId` and `unrecognisedType`.
- `makeLedgerEventId(sourceKind, externalId)` — the deterministic identity
  function #30 specifies.

## Guesses — verify in the epics that own them

- **`Send` → `selfTransferOut`.** Resolved by ADR-0007: the parser keeps the
  type and adds an explicit `pairingStatus`. A `Send` whose counterparty search
  completes with no match becomes a disposal. (#30, #32, #33)
- **`Receive` and `Credit` → `selfTransferIn` left `pending`.** Resolved by
  ADR-0022: an inbound row is the mirror of a `Send`, so it stays provisional
  until the user pairs it or #32 values it. (#32, #33)
- **`Deposit` is not a ledger event.** Resolved by ADR-0003. Only the `Purchase`
  has cost basis. (#30)

## Unknowns

- No sample with a `Sell`, a populated fee, a `Failed`/`Reversed` row, a
  Lightning send, or a non-EUR statement. Those branches are implemented but
  unverified.
- The full `Status` vocabulary beyond `Completed`/`Pending`/`Failed`.
- Whether one statement can span multiple settlement currencies.
- Whether `Transaction ID` is stable across re-exports. Dedup depends on it;
  the same is unverified for `Reference` in the current dialect.
- The current-dialect sample carried no `Transaction Type` beyond `Deposit`,
  `Purchase`, `Receive` and `Send`, all of which the mapping table already
  covers, so no type was added for it. Any other type keeps the
  `unrecognisedType` row handling.
- `Sell` (disposal) is not mapped yet — it needs a real row.
- Exchange-reported local time and UTC offset are not stored. The Strike
  statement reports `Time (UTC)`, so nothing is lost here; a future source that
  reports local time must supply it (#30).
