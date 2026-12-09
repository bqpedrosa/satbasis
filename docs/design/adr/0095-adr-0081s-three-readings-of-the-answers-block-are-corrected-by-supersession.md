# ADR-0095: ADR-0081's three readings of the `Answers:` block are corrected by supersession

- Status: Accepted
- Date: 2026-12-09
- Issues: #545, #525
- Reads: `docs/design/adr/README.md` (the append-only rule, the index row, and
  §Consequences as the place that names evidence a reader can open), ADR-0059
  (the seven-item declined clause ADR-0065's `Answers:` block quotes), ADR-0065
  (the block and the tables that carry the five), ADR-0066 (the count ADR-0065
  restates), ADR-0072 (the record ADR-0081 supersedes) and ADR-0081 (the three
  sites this record corrects), with ADR-0080, ADR-0082 and ADR-0083 as the shape
  a correction record takes
- Supersedes: three readings of ADR-0065's `Answers:` block that ADR-0081
  carries. Nothing in ADR-0081 is edited, and no rule it states moves.

  1. ADR-0081 §Decision
     (`docs/design/adr/0081-adr-0072s-two-pointers-are-corrected-by-supersession.md:73-78`,
     the clause at `:75`):

     > ADR-0065's header at `:6-12` is not a list of five: it is the `Answers:`
     > block, which quotes ADR-0059's seven-item clause, states ADR-0066's
     > superseded total with "five of those six", and, of the seven, names only
     > `Strict-Transport-Security`, the item the record leaves out.

     "names only `Strict-Transport-Security`" is displaced by §Decision's "the
     one item the block singles out". The rest of the paragraph — the block is
     not a list of five, it quotes ADR-0059's seven-item clause, it states
     ADR-0066's superseded total, and a pointer to it sends a reader to the
     record's named omission and to the superseded count — stands.

  2. ADR-0081 §Consequences, the third bullet "The cited range is not a list of
     five"
     (`docs/design/adr/0081-adr-0072s-two-pointers-are-corrected-by-supersession.md:98-105`,
     the clause at `:103-104`):

     > prints the only item the header names, at `:9-11`, beside the record's
     > declined list at `:123-127` and its §Non-goals at `:179-180`

     "prints the only item the header names" is displaced by §Decision's
     "singles out one of the seven, and names all seven in the quotation". The
     bullet's commands, its `:9-11` / `:123-127` / `:179-180` pointers and its
     "the five carried rows are the two commands' 'two tables' above" stand.

  3. The index row at `docs/design/adr/README.md:114`, ADR-0081's one-line
     summary, in its closing clause:

     > which quotes ADR-0059's seven-item clause, restates the superseded total
     > and, of the seven, names only `Strict-Transport-Security`

     The row is the log's summary and not an accepted record's bytes, so it is
     named here and not edited: its "of the seven, names only
     `Strict-Transport-Security`" is displaced by §Decision's reading, and every
     other clause it states stands.

## Context

ADR-0081 exists to send a reader away from a pointer that misdescribes
ADR-0065's `Answers:` block. Its job is the pointer, and it does it: a reader
following ADR-0072's two pointers now learns that the five items ADR-0065
carries are carried in the record's §Decision tables, and lands in the block on
the one item it leaves out. Beside that correction, though, ADR-0081 carries
three clauses that describe its single named omission as though it were the
list.

The block (`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:6-12`)
quotes ADR-0059's declined clause, and the quotation names all seven items it
declines. ADR-0059's own list
(`docs/design/adr/0059-the-origin-runs-only-what-a-per-request-nonce-names.md:149-165`)
is written out: `frame-ancestors`, `form-action`, `Trusted Types` and the response
headers this change does not add — `Referrer-Policy`, `X-Content-Type-Options`,
`Permissions-Policy`, `Strict-Transport-Security`. The block's quotation carries
`frame-ancestors`, `form-action` and `Trusted Types` before an ellipsis, then
`Referrer-Policy`, `X-Content-Type-Options`, `Permissions-Policy` and
`Strict-Transport-Security` by name. Reading it prints seven items, not one.

What the block then does with `Strict-Transport-Security` is single it out, at
`:11`: "`Strict-Transport-Security` is the ticket's own out-of-scope" — the one
item this record does not carry. That is the sentence ADR-0081's three clauses
turn into "names only" and "the only item the header names", and it is why a
reader who checks the block against the record finds seven items where the
record's prose says one.

ADR-0081's own §Context closes on the same relation, and its sentence takes the
same bound
(`docs/design/adr/0081-adr-0072s-two-pointers-are-corrected-by-supersession.md:46-48`):
"A reader following either pointer learns which item is missing and not which
five are present, and lands in the block where the superseded count still
lives." Read as what a pointer *does* — it sends a reader to `:11`'s omission and
to the superseded total — the sentence stands. Read as a claim about what the
block names, it is false on the same evidence as the three clauses below: the
five ADR-0065 carries are named inside the quotation too, as items of ADR-0059's
declined list. What the block does not carry is a value, a reason or a row for
any of the five — what ADR-0065 decides about each — and that is what §Decision's
closing paragraph says. The correction restores that reading in the three
clauses, and the log is append-only (`docs/design/adr/README.md`), so each is a
record that quotes it, in ADR-0082's shape.

The three clauses are load-bearing for a search: `rg -n 'names only'` over the
log prints ADR-0081's §Decision and its index row, so a reader who wants the
block's reading lands on the false one twice before opening ADR-0065.

## Decision

### The block quotes all seven and singles out one

ADR-0065's `Answers:` block
(`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:6-12`)
is read this way: it quotes ADR-0059's seven-item declined clause, so all seven
items are named inside the quotation, and it singles out only
`Strict-Transport-Security` — at `:11`, "the ticket's own out-of-scope" — as the
one item ADR-0065 does not carry. The correction's word is "singles out", and
"the one item the block singles out"; it is never "names only" or "the only item
the block names" applied to the block as a list.

The five ADR-0065 carries appear in the block only inside the quotation of the
items ADR-0059 declines — named there as declined, with no value and no reason
for any of them — and the place they are named as carried is the record's
§Decision tables: the rows at `:49-51` (`frame-ancestors` and `form-action`) and
`:68-70` (`Referrer-Policy`, `X-Content-Type-Options`, `Permissions-Policy`),
which this record does not move. ADR-0081's correction of ADR-0072's two
pointers stands, and ADR-0066's split stands: five of the seven are carried here
and `Strict-Transport-Security` and Trusted Types are not, the first because the
ticket puts it out of scope and the second because its work lives in `#459`
(ADR-0072).

### The index row is where the search lands

`rg -n 'names only' docs/design/adr/README.md` prints ADR-0081's row, so a
correction written only inside a record would leave the search landing on the
false summary. The row this change appends carries the false phrases and the
corrected reading beside them, and ADR-0081's row keeps its own bytes: the log
forbids editing an ADR, and the index row is not one, so the correction is the
new row rather than a rewrite of the old summary. A reader who follows either row
reads the block's actual shape.

## Consequences

- **The block's seven items are printed from a fresh checkout.** `sed -n '6,13p'
  docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md`
  prints the `Answers:` block with its quotation, its "five of those six" and its
  `:11` sentence, so a reader counts the seven named items and reads the one the
  block singles out without opening a run.
- **The three displaced clauses are printed beside it.** `sed -n '73,78p;98,105p'
  docs/design/adr/0081-adr-0072s-two-pointers-are-corrected-by-supersession.md`
  prints §Decision's "names only `Strict-Transport-Security`" and the third
  §Consequences bullet's "prints the only item the header names", and
  `sed -n '114p' docs/design/adr/README.md` prints the row's own "of the seven,
  names only `Strict-Transport-Security`".
- **The search prints the correction beside the false claim.** `rg -n 'names
  only' docs/design/adr/README.md` prints ADR-0081's row and this record's row
  together, and `rg -n 'only item the header names'
  docs/design/adr/README.md docs/design/adr/0081-adr-0072s-two-pointers-are-corrected-by-supersession.md`
  prints ADR-0081's clause beside the row that corrects it.
- **No accepted record is edited.** `git show --stat HEAD` names this change's
  two added records and their two index rows, and one `git log --oneline -1 --
  <record>` per untouched record prints that record's own author commit: `git
  log --oneline -1 --
  docs/design/adr/0081-adr-0072s-two-pointers-are-corrected-by-supersession.md`
  for ADR-0081 and `git log --oneline -1 --
  docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md`
  for ADR-0065 — one path each, because a single invocation naming several
  prints only the newest commit touching any of them.
  `docs/design/adr/README.md` is not among them, because this change appends to
  it: this change edits none of ADR-0059, ADR-0065, ADR-0066, ADR-0072 or
  ADR-0081.
- **The index row is where a reader following ADR-0072's pointer lands.**
  `rg -n '0095' docs/design/adr/README.md` prints it, and it names
  `names only`, `only item the header names`, the `:75` and `:103` sites and the
  corrected reading, which are the words and lines the superseded clauses are
  searched by.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh 545` runs the project's gates over the tree this
  record lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Editing ADR-0081's, ADR-0065's, ADR-0059's, ADR-0066's or ADR-0072's bytes,
  or rewriting ADR-0081's index-row summary.** The log is append-only; the
  correction is this record and its own row.
- **Restating ADR-0066's item count or ADR-0072's correction.** Both stand as
  written; this record moves only the block's three descriptions.
- **Re-opening where the five are named.** ADR-0081's `:49-51` / `:68-70` tables
  are what a reader is sent to, and this record keeps that correction.
