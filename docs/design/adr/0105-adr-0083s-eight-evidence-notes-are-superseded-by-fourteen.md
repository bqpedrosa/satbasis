# ADR-0105: ADR-0083's "eight evidence notes" is superseded by fourteen

- Status: Accepted
- Date: 2026-12-12
- Issues: #587
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0083 (the record whose
  count this one corrects), `apps/web/playwright/evidence/` (the fourteen
  notes the count is read from) and `docs/agents/test-strategy.md` (the one
  home of what a note must carry)
- Supersedes: one clause of ADR-0083. Nothing in ADR-0083 is edited, and no
  rule it states moves.

  ADR-0083 §Decision
  (`docs/design/adr/0083-adr-0076s-five-red-notes-is-superseded-by-the-eight.md:46`):

  > `apps/web/playwright/evidence/` holds eight notes at this commit:

  "holds eight notes" is displaced by §Decision's "The class is fourteen
  notes". ADR-0083's list, its correction of ADR-0076's five and the pointer
  to `docs/agents/test-strategy.md` §Rules stand.

## Context

ADR-0083 was written on 2026-11-29, when `apps/web/playwright/evidence/` held
eight notes, and its §Decision counted them. Six notes have arrived since:
`482-activity-keyboard-edit.md` and `482-activity-pointer-edit.md` (#482),
`490-refuses-the-wrong-passphrase.md` (#490), `543-suite-bound.md` (#543),
`548-worker-bound-narrower-widths.md` (#548) and
`574-narrower-widths-remeasurement.md` (#574). The directory therefore holds
fourteen, and the sentence a reader follows to that directory now states a
class more than a third smaller than the one they land on.

The log is append-only (`docs/design/adr/README.md`), so the correction is a
record that quotes the clause, in ADR-0083's own shape against ADR-0076, and
no accepted record's bytes change.

## Decision

### The class is fourteen notes

`apps/web/playwright/evidence/` holds fourteen notes at this commit: the
eight ADR-0083 names — `440-activity-reload.md`, `441-stalled-seed.md`,
`448-activity-reload.md`, `448-health-case.md`,
`448-unpaired-deeper-scan.md`, `462-import-landing.md`,
`462-missing-backup.md` and `462-paired-history.md` — plus the six arrivals:

- `apps/web/playwright/evidence/482-activity-keyboard-edit.md`
- `apps/web/playwright/evidence/482-activity-pointer-edit.md`
- `apps/web/playwright/evidence/490-refuses-the-wrong-passphrase.md`
- `apps/web/playwright/evidence/543-suite-bound.md`
- `apps/web/playwright/evidence/548-worker-bound-narrower-widths.md`
- `apps/web/playwright/evidence/574-narrower-widths-remeasurement.md`

"The fourteen notes under that directory" is what ADR-0083's sentence reads,
and the pointer beside it still opens the directory it names.

### What a note must carry has one home

`docs/agents/test-strategy.md` §Rules states what a note is, where it sits,
what it carries and that it holds no rule. This record states no such shape,
for the reason ADR-0083 §Decision gives: how many notes a directory holds is
a design-log fact and belongs in the log that counted it, while the
convention a note follows belongs in the agent document.

## Consequences

- **The superseded words are printed from a fresh checkout.** `sed -n '46p'
  docs/design/adr/0083-adr-0076s-five-red-notes-is-superseded-by-the-eight.md`
  prints the clause this record quotes, which still reads "eight" because
  ADR-0083 is not edited; this record is where the correction is found.
- **The class is the directory's fourteen.** `ls apps/web/playwright/evidence`
  prints the fourteen paths named above.
- **The convention's home is the agent document.** `rg -n 'kept measurement and
  holds no rule' docs/agents/test-strategy.md` prints the bullet that states
  it, and this record repeats none of its contents.
- **The index row is where a reader following ADR-0083's clause lands.**
  `rg -n '0105' docs/design/adr/README.md` prints it, and it names the
  fourteen notes, the six that arrived last and the document the convention
  lives in.
- **No accepted record is edited.** `git log --oneline -1 --
  docs/design/adr/0083-adr-0076s-five-red-notes-is-superseded-by-the-eight.md`
  prints the commit that wrote ADR-0083, not this change's.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh` runs the project's gates over the tree this
  record lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Editing ADR-0083.** The log is append-only; the correction is this record,
  and the accepted record keeps the count it was written with.
- **Moving any other clause of ADR-0083.** Its correction of ADR-0076, the
  pointer to `docs/agents/test-strategy.md` §Rules and every other clause
  stand.
- **Restating what a note must carry.** That shape has one home,
  `docs/agents/test-strategy.md` §Rules, and this record points at it.
- **Rewriting, renaming or removing any of the fourteen notes, or
  re-measuring their runs.** They are kept measurements from the tickets they
  name.
