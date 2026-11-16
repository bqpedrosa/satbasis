# ADR-0056: The sources.md headings enumeration in ADR-0055 is replaced

- Status: Accepted
- Date: 2026-11-16
- Issues: #403 (collected by #408, the debt ticket for the 2026-11-16 window)
- Reads: ADR-0055 (the record whose §Context enumeration this one replaces, and
  whose §Decision's §Screen citation, fifth supersession and §"What the copy may
  still say" all stand), `docs/design/adr/README.md` (the append-only rule this
  record follows), ADR-0048 and ADR-0046 (the corrective shape: what stands,
  what it replaces quoted from the superseded bytes, and what holds each half),
  ADR-0043 (the surgical precedent: one clause, nothing else), and
  `docs/design/field-lists/sources.md` §Screen (the section under which the
  three rows ADR-0055 quotes sit)
- Supersedes: ADR-0055 §Context's third bullet, its enumeration clause —
  "the document's headings are §Screen, §Add-source dialog, §Wallet row and
  §Remove-source confirm" (the clause runs across `0055:80-81`: `:80` ends
  "the document's headings are" and `:81` carries the enumeration). Nothing
  else in ADR-0055 is touched:
  its §Decision's "The three rows are read under §Screen", its fifth
  supersession and its §"What the copy may still say" stand, and its bytes are
  not edited.

## Context

#403 is one finding against the record above: its §Context sentence names four
headings of `docs/design/field-lists/sources.md` as "the document's headings",
and that list is not the document's headings.
`rg -n '^#+ ' docs/design/field-lists/sources.md` prints sixteen, the four the
sentence names are among them, and the document's other sections — including
the `###` subsections under §Add-source dialog — are not.

The claim the sentence carries is not in doubt, and is not what this record
replaces: §rows is not a heading of that document, and the three rows ADR-0055
and ADR-0054 quote are at `:40`, `:42` and `:43` under §Screen. What is wrong
is an enumeration presented as complete, in a record whose subject is the
accuracy of evidence.

The field list is the specification and the enumeration is the record's error:
deleting or renaming headings so the sentence becomes true would invert which
document is authoritative. The log is append-only
(`docs/design/adr/README.md`), so the correction is a new record naming the
sentence it replaces rather than an edit of ADR-0055.

## Decision

### §rows is not a heading, and no enumeration stands in its place

The clause is replaced by: `docs/design/field-lists/sources.md` has no §rows
heading, and the three rows the record cites are at `:40`, `:42` and `:43`
under §Screen — the section ADR-0055's own `Reads:` line already names.

The replacement is no second enumeration of the document. It names §Screen only
to say where the three rows sit — the section ADR-0055's own `Reads:` line and
its §Decision at `0055:134` already name — and repeats no heading of the
document as a list. A list of a document's sections is a second statement of
that document, and it goes stale the moment a section is added, renamed or
dropped, which is the defect this record repairs. What the sentence has to
carry is that the cited section does not exist and where the rows actually
sit; a reader who wants the document's sections opens the file or runs the
command §Consequences gives.

### What stands in ADR-0055

ADR-0055 §Decision's subsection "The three rows are read under §Screen"
(`0055:134`) already states the claim the replaced clause was there to
support — its `:136-139` cites `:40`, `:42` and `:43` under §Screen — and it
stands. So do the record's fifth supersession — the division of scope between
`Sources.strikeKey.privacyStored` and `Settings.trust.shared` — and its §"What
the copy may still say", whose quotation of `README.md:13`'s transmission
clause is still exact because #408 amends only the principle's lead sentence
and leaves that clause byte-identical. Nothing else in ADR-0055 is reached,
and no second supersession is owed.

## Consequences

- **The claim is held by a path, a command and three lines a fresh checkout
  carries.** `rg -n '^#+ ' docs/design/field-lists/sources.md` prints the
  document's sixteen headings and §rows is not among them, while
  `rg -n '§rows' docs/design/field-lists/sources.md` prints nothing.
  `rg -n '^## Screen' docs/design/field-lists/sources.md` prints
  `31:## Screen`, and
  `rg -n '^\| Row: (status badge|last synced|last error)' docs/design/field-lists/sources.md`
  prints `40:`, `42:` and `43:`, the three rows ADR-0055 cites.
- **The clause it replaces is read from ADR-0055's bytes, and §Decision
  stands.** `sed -n '80,81p' docs/design/adr/0055-*.md` prints the two lines
  the quotation runs across, and
  `rg -n '^### The three rows are read under §Screen' docs/design/adr/0055-*.md`
  prints `134:`, the §Decision subsection that already states the claim the
  replaced clause was there to support.
- **No accepted record is edited, and the field list is untouched.** The log's
  rule is that a later decision supersedes an earlier one with a new record
  that names it, so ADR-0055 keeps its bytes;
  `docs/design/field-lists/sources.md` is changed by no hunk, because its
  headings are the specification; and `docs/design/adr/README.md` gains
  exactly one row, for this record.
- **What no case holds, stated so this record claims none of it.** No test
  reads either ADR — `rg -n 'docs/design/adr' --glob '*.test.*' --glob '*.spec.*'`
  prints nothing — as ADR-0055 §Consequences says of its own sentences: the
  replaced clause is read, not executed, and this change moves no behaviour,
  schema, store, dependency or rendered string, so `pnpm test:unit` is
  unaffected. The diff names `README.md`, this record and
  `docs/design/adr/README.md`, none of them under a judged package root, so
  `node scripts/coverage-changed.mjs` prints nothing and exits zero: the
  changed-lines gate has no line to judge here.
