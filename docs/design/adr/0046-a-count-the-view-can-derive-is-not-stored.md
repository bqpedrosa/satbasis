# ADR-0046: A count the view can derive is not stored

- Status: Accepted
- Date: 2026-11-04
- Issues: #269
- Reads: ADR-0045 (a row with no bitcoin in it is skipped, not unreadable: the
  `CsvImportRowClass` type, the exhaustive `CSV_IMPORT_ROW_CLASS_BY_REASON` map,
  the `csvImportRowClass` predicate, the muted headline, and the partition of the
  body rows), ADR-0035 (a non-`BTC` row is an `unrecognisedRows` entry with a
  reason code), ADR-0014 (re-import merges, and the import keeps the parser's
  counts)
- Supersedes: ADR-0045's two sentences that put the class's count on the report —
  "**The report carries the class's count.** `CsvImportReport` gains
  `outOfScope: number`, and both dialects compute it from the rows they are about
  to return, inside the one place each builds its result", and, in "**The counts
  stay a partition of the body rows.**", "The import keeps the parser's
  `outOfScope` beside the parser's `skipped` and `unrecognisedRows`". Everything
  else in ADR-0045 stands and it is not edited: the class, the exhaustive map,
  the predicate, the muted headline, the not-read headline and the partition of
  the body rows are untouched, and the row stays where ADR-0035 put it.

## Context

ADR-0045 decided that a reason code decides a row's class, and that the card
reports the out-of-scope class under a headline of its own. It also decided that
`CsvImportReport` carries `outOfScope: number`, which both dialects compute from
the rows they are about to return.

That field is a second statement of one fact. The class is already decided by
`csvImportRowClass(row.reason)` over the report's `unrecognisedRows`, and the card
already renders those rows in order to choose the headline. A number beside them
says the same thing a second time, and two statements of one fact can disagree:
a row can be appended to the array after the figure is taken, an exit branch can
return the rows without recomputing it, and a literal supplied by hand — which a
test had to supply — can name a class no row holds at all.

The field also cost more than it carried. Filling it was the only reason either
dialect's parser entered this change's diff, and a gate scoped by file charges a
changed file for its whole uncovered-mutant debt: two lines that fill one integer
opted each parser's existing debt into the check, and the change was refused for
code it never touched. A figure the view can derive is not worth that.

## Decision

**The field goes, and the view derives the count from the rows it renders.**
`CsvImportReport` drops `outOfScope`, and the card filters the report's
`unrecognisedRows` with `csvImportRowClass(row.reason)`, counting the
out-of-scope list it is already holding to decide whether to render a muted
headline. Nothing replaces the field: no other stored count, no second array, and
no per-row stored class.

**Everything ADR-0045 decided about the class stands.** `CsvImportRowClass`
(`"outOfScope" | "notRead"`), the one exhaustive `CSV_IMPORT_ROW_CLASS_BY_REASON`
map and the `csvImportRowClass` predicate are unchanged, and they remain the one
place a reason is classified. Because the map is exhaustive over
`CsvImportRowReason`, a reason code added without a class is still a type error,
and the component still holds no reason-to-class literal of its own.

**The two headlines and the partition are unchanged.** A report holding an
out-of-scope row renders the muted headline and those rows; the rows of the
not-read class stay under the destructive headline, whose count excludes them. A
report holding no out-of-scope row renders no muted headline and its counts line
is exactly what it was. For a file whose header resolves, the counts remain a
partition of the non-blank body rows, with `unrecognisedRows` split between the
two classes.

**What a report carries is what a reader of it can disagree with.** A count is
stored only when it is a fact of the parse that the rows do not already state —
`imported`, `updated`, `skipped` and `duplicated` are counts of what the merge
did, which no array in the report records. The out-of-scope figure is not one of
those, and the report does not carry it.

## Consequences

- **The figure cannot drift from the rows.** The card's muted headline and the
  list under it are counted by one expression over `unrecognisedRows`, so a row
  appended, dropped or re-reasoned changes both or neither.
- **A count with no row behind it is impossible.** No caller can hand a report a
  figure the rows do not support, and a test no longer needs a literal to say
  what the class holds.
- **Both dialects return to what they returned before ADR-0045's field.** The
  parsers store nothing about the class; the class is read, in the view, from the
  reason each row already carries.
- **The specifications say where the figure lives.**
  `docs/design/field-lists/sources.md` names its value as
  `CsvImportReport.unrecognisedRows[]` filtered by `csvImportRowClass(reason)`
  with source `derived`, in both dialects' tables —
  `docs/design/coinbase-csv.md` and `docs/design/strike-csv.md` say the same per
  dialect, and the field list's two rows are in the table of the dialect that
  holds the class: a Coinbase export declares rows holding no bitcoin, and Strike
  emits no reason of that class.
- **No ledger event, stored row, backup or relay route changes.** The report is
  never persisted or transported; this is a contract field removed and a
  rendering that already had the rows.
