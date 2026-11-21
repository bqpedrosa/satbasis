# ADR-0045: A row with no bitcoin in it is skipped, not unreadable

- Status: Accepted
- Date: 2026-11-04
- Issues: #269
- Reads: ADR-0035 (a Coinbase export imports with a recorded, fee-inclusive
  basis, and a non-`BTC` row is an `unrecognisedRows` entry with a reason code),
  ADR-0014 (re-import merges, and the import keeps the parser's counts), ADR-0017
  (demo data lives in core fixtures)
- Supersedes: none. ADR-0035's accepted sentence — a row whose `Asset` is not
  `BTC` "is an `unrecognisedRows` entry with a reason code and produces no event"
  — stands, and this record depends on it rather than narrowing it: the row keeps
  its place in `unrecognisedRows`, and only its class and its count are added.

## Context

ADR-0035 decided that a Coinbase row whose `Asset` is not `BTC` is an
`unrecognisedAsset` row: it produces no event and carries a reason code, because
"the reason code is the only thing that tells a user which column to look at".
That decision is right, and this record does not touch it.

What the decision did not say is how that row is *reported*. Every entry of
`CsvImportReport.unrecognisedRows` was rendered under one destructive headline —
"N rows couldn't be read" — so a Coinbase export of a real account announced a
failure for rows the dialect declined on purpose. A SEPA withdrawal printed with
`Asset` `EUR`, an `ETH` purchase, and a `BTC` row carrying an unmapped
`Transaction Type` all reached the same headline and the same count.

The row classes are not the same fact. A row holding no bitcoin is a row the
dialect has nothing to read: it is skipped, and skipping it is correct. A row
that may carry bitcoin and was declined or could not be parsed is a row whose
basis is missing from the ledger: it could not be read, and saying so is what
the destructive headline is for. One headline for both told a person calibrating
"did my import land?" that something was wrong with their file, and inflated the
figure by the rows that must be ignored — while the rows that genuinely matter
were indistinguishable from them. #269 is the change that reports the two apart.

## Decision

**A reason code decides the class, and the class is the contract's.** The
contract gains `CsvImportRowClass` (`"outOfScope" | "notRead"`), one exhaustive
`CSV_IMPORT_ROW_CLASS_BY_REASON` mapping every `CsvImportRowReason` to a class,
and the predicate `csvImportRowClass`. `unrecognisedAsset` alone is
`outOfScope`; `unrecognisedType`, `unrecognisedCurrency`, `invalidDate`,
`invalidAmount`, `missingAmount`, `missingTransactionId` and
`unrecognisedColumns` are `notRead`. Because the map is exhaustive over the
reason set, a reason code added without a class is a type error; the component
holds no reason-to-class literal of its own, so the parser and the copy cannot
drift apart.

**The class is derived, not stored, and the row stays where ADR-0035 put it.**
`CsvImportUnrecognisedRow` keeps `line`, `raw` and `reason`, and the row remains
an entry of `unrecognisedRows`. A stored class beside the reason would be the
same fact written twice, able to disagree with itself; a second array would make
ADR-0035's sentence false and need a superseding record. Neither is done.

**The report carries the class's count.** `CsvImportReport` gains
`outOfScope: number`, and both dialects compute it from the rows they are about
to return, inside the one place each builds its result. The count and the rows
therefore cannot part: a row classified out-of-scope is counted by the same
statement that collects it, on every exit of both parsers. `skipped` keeps its
meaning — recognised rows not applied because their status is unfinished — and
is not reused for this class.

**The card reports the class with its own headline.** A report holding a row the
class map calls out of scope renders a muted headline counting that class's
rows, then those rows; the rows of the not-read class stay under the destructive
headline, whose count excludes the out-of-scope rows. A report with no
out-of-scope row renders no muted headline and its counts line is exactly the
one rendered before, so a Strike report — whose dialect has no reason of this
class — is unchanged in shape and rendering. The two class lists share one row
markup, so a row still shows its line number, its raw text and its translated
reason under either headline.

**The counts stay a partition of the body rows.** For a file whose header
resolves, `imported + updated + skipped + duplicated + unrecognisedRows.length`
equals the number of non-blank body rows, with the `unrecognisedRows` split
between the two classes. The import keeps the parser's `outOfScope` beside the
parser's `skipped` and `unrecognisedRows`, as ADR-0014 already decides for the
rest of the report.

**The unresolved-header path is left as ADR-0035 states it.** When no row
satisfies the header test, every non-blank line — the header line included — is
one `unrecognisedColumns` entry, and that entry is not-read. Re-counting that
path so its counts partition the body rows is a separate decision about a file
nothing could be read from, and it is not taken here.

## Consequences

- **A skipped row no longer reads as a failure.** A Coinbase card whose only
  declared rows carry `unrecognisedAsset` — the out-of-scope reason — says that
  those rows were skipped and why, instead of shouting that they could not be
  read, and the destructive headline's figure is no longer inflated by rows the
  dialect must ignore.
- **A declined bitcoin row still reads as a failure.** An unmapped
  `Transaction Type`, a mismatched currency, and an unreadable date, amount,
  transaction id or header keep the destructive headline; their basis is
  genuinely missing and nothing about this record says otherwise.
- **The reason vocabulary is unchanged.** `unrecognisedAsset` stays the code and
  every `Sources.report.reasons.*` message keeps its own text; the new copy is
  one key beside them, and it names the class rather than reusing the `skipped`
  count's wording, so a card showing "0 skipped" and "1 row skipped — no bitcoin
  in it" shows two different figures.
- **No ledger event, stored row, backup or relay route changes.** The report is
  never persisted or transported; this is a contract field and a rendering.
- **The specifications are updated with it.**
  `docs/design/coinbase-csv.md` and `docs/design/strike-csv.md` state the new
  field per dialect, `docs/design/glossary.md` defines the class, and
  `docs/design/field-lists/sources.md` gains its rows.
- **The Coinbase type map is not extended.** Reading the row types ADR-0035 does
  not map, and deciding what each one becomes, needs its own record and is #270.
