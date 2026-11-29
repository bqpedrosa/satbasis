# ADR-0081: ADR-0072's two pointers are corrected by supersession

- Status: Accepted
- Date: 2026-11-29
- Issues: #465
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0072 (the record whose two
  pointer sentences this one supersedes), ADR-0065 (the record the pointers
  reach), ADR-0066 (the split this record leaves alone) and ADR-0059 (the
  seven-item clause ADR-0065's header quotes)
- Supersedes: two pointer sentences of ADR-0072. Nothing in ADR-0072 is edited,
  and no rule it states moves.

  1. ADR-0072 §Context
     (`docs/design/adr/0072-adr-0066s-item-count-is-corrected-by-supersession.md:44-47`):

     > ADR-0065's header
     > (`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:6-12`)
     > names the five it carries: `frame-ancestors`, `form-action`,
     > `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy`.

     "ADR-0065's header … names the five it carries" is displaced by §Decision's
     "The five are named in the tables, not in the header". The rest of the
     sentence — the five names themselves, and the two ADR-0066 gives their own
     homes at `:31-33` — stands.

  2. ADR-0072 §Consequences, the "two headers and `rg`" bullet
     (`docs/design/adr/0072-adr-0066s-item-count-is-corrected-by-supersession.md:80-82`):

     > The five ADR-0065
     > carries are named in its own header
     > (`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:6-12`),

     "The five ADR-0065 carries are named in its own header" is displaced by the
     same decision: they are the §Decision tables' rows. The rest of the bullet —
     the two homes at `:31-33` and the `rg` over both records — stands.

## Context

ADR-0072 sends a reader to
`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:6-12`
twice, as the place the five items ADR-0065 carries are named. That range is
ADR-0065's `Answers:` block. It quotes ADR-0059's seven-item declined clause,
restates the total ADR-0066 corrects with "This record carries five of those six",
and, of the seven, identifies only `Strict-Transport-Security` — the item it does
not carry. A reader following either pointer learns which item is missing and not
which five are present, and lands in the block where the superseded count still
lives.

The five are named a few lines below, in the record's §Decision tables:
`frame-ancestors` and `form-action` are the two rows of the directive table
(`:49-51`), and `X-Content-Type-Options`, `Referrer-Policy` and
`Permissions-Policy` are the three rows of the header table (`:68-70`).
`docs/design/adr/README.md` requires a §Consequences clause to name evidence a
reader can open, and a range that identifies one of the two sets a count divides
sends the reader to the wrong one.

The log is append-only (`docs/design/adr/README.md`), so the correction is a new
record that quotes the pointers it displaces, in ADR-0056's shape for a pointer
and ADR-0069's for the rest.

## Decision

### The five are named in the tables, not in the header

`frame-ancestors` and `form-action` are the two rows of ADR-0065's directive
table (`docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md:49-51`),
and `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy` are the
three rows of its header table (`:68-70`). Each row carries the value and the
reason, so a reader sent there reads the five itself rather than an assertion
about its size.

ADR-0065's header at `:6-12` is not a list of five: it is the `Answers:` block,
which quotes ADR-0059's seven-item clause, states ADR-0066's superseded total with
"five of those six", and, of the seven, names only `Strict-Transport-Security`,
the item the record leaves out. A pointer to the header for the five therefore
sends a reader to the record's one named omission and to the count ADR-0066
corrects.

The split ADR-0066 divides is unchanged: ADR-0065 carries five of the seven,
`Strict-Transport-Security` is the ticket's own out-of-scope, and Trusted Types is
declined as later work with `#459` as its home. This record moves where the five
are named and nothing else.

## Consequences

- **The superseded pointers are printed from a fresh checkout.**
  `sed -n '44,47p;80,82p'
  docs/design/adr/0072-adr-0066s-item-count-is-corrected-by-supersession.md`
  prints both, so a reader checks the quotations against ADR-0072's own bytes
  without opening a run.
- **The corrected claim is held by two tables.** `sed -n '48,51p;66,70p'
  docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md`
  prints both tables with their five rows, and `rg -n
  'frame-ancestors|form-action|X-Content-Type-Options|Referrer-Policy|Permissions-Policy'
  docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md`
  prints the rows beside the prose that reads them.
- **The cited range is not a list of five.** `sed -n '6,13p'
  docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md`
  prints the `Answers:` block with its "five of those six", and `rg -n
  'Strict-Transport-Security'
  docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md`
  prints the only item the header names, at `:9-11`, beside the record's declined
  list at `:123-127` and its §Non-goals at `:179-180`; the five carried rows are
  the two commands' "two tables" above.
- **No accepted record is edited.** `git log --oneline -1 --
  docs/design/adr/0072-adr-0066s-item-count-is-corrected-by-supersession.md
  docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md`
  prints each record's own author commit, not this change's, and `git show --stat
  HEAD` names this change's added records and their index rows: this change adds a
  record and edits none of ADR-0059, ADR-0065, ADR-0066 or ADR-0072.
- **The index row is where a reader following ADR-0072's pointer lands.**
  `rg -n '0081' docs/design/adr/README.md` prints it, and it names
  `frame-ancestors`, `Strict-Transport-Security` and the `:49-51`/`:68-70` rows,
  which are the words and lines the superseded pointer is searched by.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh` runs the project's gates over the tree this record
  lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Editing ADR-0059, ADR-0065, ADR-0066 or ADR-0072, or renumbering the index.**
  The log is append-only; the correction is this record.
- **Restating ADR-0066's count or ADR-0072's own correction.** Both stand as
  written; this record moves only the places the five are named.
- **Re-opening what each item's home is, or carrying
  `Strict-Transport-Security` or Trusted Types here.** ADR-0065 and ADR-0066
  state those, and `#459` carries the Trusted Types work.
