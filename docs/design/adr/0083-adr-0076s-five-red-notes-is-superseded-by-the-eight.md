# ADR-0083: ADR-0076's "five red notes" is superseded by the eight

- Status: Accepted
- Date: 2026-11-29
- Issues: #472
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0076 (the record whose
  count this one corrects), `apps/web/playwright/evidence/` (the eight notes the
  count is read from) and `docs/agents/test-strategy.md` (the one home of what a
  note must carry)
- Supersedes: one clause of ADR-0076. Nothing in ADR-0076 is edited, and no rule
  it states moves.

  ADR-0076 §Context
  (`docs/design/adr/0076-a-document-publishes-its-boot-state-and-a-browser-test-settles-on-it.md:20-22`):

  > `apps/web/playwright/evidence/440-activity-reload.md` kept the trace of the
  > mechanism the five red notes under that directory share: a case's third
  > `page.reload()` was issued 60 ms after `page.goto("/activity")` resolved into a
  > document whose `mockServiceWorker.js` had not been fetched, was cancelled as
  > `net::ERR_ABORTED` before dispatch, and was re-issued 8 ms later.

  "the five red notes" is displaced by §Decision's "The class is eight notes".
  The trace, the mechanism it names and the pointer to
  `440-activity-reload.md` stand.

## Context

ADR-0076 was written on 2026-11-26, when `apps/web/playwright/evidence/` held
five notes, and its §Context counted them: "the mechanism the five red notes
under that directory share".

Three notes have arrived since: `462-import-landing.md`, `462-missing-backup.md`
and `462-paired-history.md`, all added by `af690568` (#462, 2026-11-29). The
directory therefore holds eight, and the sentence a reader follows to that
directory now states a class a third smaller than the one they land on.

The log is append-only (`docs/design/adr/README.md`), so the correction is a
record that quotes the clause, in ADR-0069's shape, and no accepted record's
bytes change.

## Decision

### The class is eight notes

`apps/web/playwright/evidence/` holds eight notes at this commit:

- `apps/web/playwright/evidence/440-activity-reload.md`
- `apps/web/playwright/evidence/441-stalled-seed.md`
- `apps/web/playwright/evidence/448-activity-reload.md`
- `apps/web/playwright/evidence/448-health-case.md`
- `apps/web/playwright/evidence/448-unpaired-deeper-scan.md`
- `apps/web/playwright/evidence/462-import-landing.md`
- `apps/web/playwright/evidence/462-missing-backup.md`
- `apps/web/playwright/evidence/462-paired-history.md`

"The eight red notes under that directory share" is what ADR-0076's sentence
reads, and the pointer beside it still opens the note it names.

### What a note must carry has one home

`docs/agents/test-strategy.md` §Rules states what a note is, where it sits, what
it carries and that it holds no rule. This record states no such shape, for the
reason the one-fact-one-home test in `docs/agents/README.md` gives: how many
notes a directory holds is a design-log fact and belongs in the log that
counted it, while the convention a note follows belongs in the agent document. A
reader wanting the convention opens that document; a reader wanting the class's
size opens this record.

## Consequences

- **The superseded words are printed from a fresh checkout.** `sed -n '20,22p'
  docs/design/adr/0076-a-document-publishes-its-boot-state-and-a-browser-test-settles-on-it.md`
  prints the clause this record quotes, which still reads "five" because ADR-0076
  is not edited; this record is where the correction is found.
- **The class is the directory's eight.** `ls apps/web/playwright/evidence`
  prints the eight paths named above, and `git show --name-only --format=""
  af690568 -- apps/web/playwright/evidence` prints the three `462-…` notes that
  made five stale after ADR-0076 was accepted.
- **The convention's home is the agent document.** `rg -n 'kept measurement and
  holds no rule' docs/agents/test-strategy.md` prints the bullet that states it,
  and this record repeats none of its contents.
- **The index row is where a reader following ADR-0076's clause lands.**
  `rg -n '0083' docs/design/adr/README.md` prints it, and it names the eight
  notes, the three that arrived last and the document the convention lives in.
- **No accepted record is edited.** `git show --stat HEAD` names this record and
  `docs/design/adr/README.md`, and `git log --oneline -1 --
  docs/design/adr/0076-a-document-publishes-its-boot-state-and-a-browser-test-settles-on-it.md`
  prints the commit that wrote ADR-0076, not this change's.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh` runs the project's gates over the tree this record
  lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Editing ADR-0076.** The log is append-only; the correction is this record,
  and the accepted record keeps the count it was written with.
- **Moving any other clause of ADR-0076.** The trace, the mechanism, the
  readiness observations and the pointer to `440-activity-reload.md` stand.
- **Restating what a note must carry.** That shape has one home,
  `docs/agents/test-strategy.md` §Rules, and this record points at it.
- **Rewriting, renaming or removing any of the eight notes, or re-measuring
  their runs.** They are kept measurements from the tickets they name.
