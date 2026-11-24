# ADR-0069: ADR-0062's restore-mapping clause is corrected by supersession

- Status: Accepted
- Date: 2026-11-24
- Issues: #448
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0062 (the record whose
  evidence clause this one supersedes), ADR-0063 (the corrective shape this
  record copies), `apps/web/src/lib/backup/restore.ts` (where the failure code is
  declared and thrown) and
  `apps/web/src/app/(app)/settings/_components/backup-card.tsx` (where the code
  meets its copy)
- Supersedes: one evidence clause of ADR-0062. Nothing in ADR-0062 is edited, and
  no rule it states moves.

  1. ADR-0062 §Consequences
     (`docs/design/adr/0062-a-deleted-entry-leaves-a-tombstone-the-producers-read.md:137-139`):

     > It reads the header with `readBackupVersion` before decrypting and answers
     > `unsupported-version`, which `apps/web/src/lib/backup/restore.ts` maps to
     > `Settings.backup.restoreErrorVersion`.

     "`apps/web/src/lib/backup/restore.ts` maps to
     `Settings.backup.restoreErrorVersion`" is displaced by §Decision's "The code
     and its copy live in two paths": `restore.ts` declares the code and throws
     it, and the map is `RESTORE_MESSAGE_KEYS` in `backup-card.tsx`. The rest of
     the clause — a bumped version makes a predating reader refuse, and the person
     is told the file is newer — stands, and the restore path that reads
     `readBackupVersion` as `readVersion` does stand.

## Context

The finding is evidence, not a rule. ADR-0062's decision — a deleted entry leaves
a tombstone, and the payload member forces a predating reader to refuse rather
than silently strip it — is not in doubt, and its consequence sentences about the
refusal are what a later change reads to find where the "file is newer" copy
comes from.

The sentence names the wrong path. `apps/web/src/lib/backup/restore.ts` holds the
code: `RestoreFailure` declares `"unsupported-version"`
(`apps/web/src/lib/backup/restore.ts:17-18`) and `restoreFromBackup` throws
`new RestoreError("unsupported-version")`
(`apps/web/src/lib/backup/restore.ts:145`) when the header's version is outside
`SUPPORTED_BACKUP_VERSIONS`. That file names no message key, and it does not
import one.

The map from code to copy is a component's:
`RESTORE_MESSAGE_KEYS` at
`apps/web/src/app/(app)/settings/_components/backup-card.tsx:26` is
`{"unsupported-version": "restoreErrorVersion", corrupt: …, unreadable: …, failed: …} as const satisfies Record<RestoreFailure, string>`,
and the card renders `t(RESTORE_MESSAGE_KEYS[failure])` at
`apps/web/src/app/(app)/settings/_components/backup-card.tsx:216`. The log is
append-only (`docs/design/adr/README.md`), so the correction is a new record that
quotes the sentence it displaces, in ADR-0063's shape.

## Decision

### The code and its copy live in two paths

`unsupported-version` originates in `apps/web/src/lib/backup/restore.ts`: the code
set is `RestoreFailure` at `:17-18`, and the throw is `:145`. The copy is chosen
in `apps/web/src/app/(app)/settings/_components/backup-card.tsx`:
`RESTORE_MESSAGE_KEYS` at `:26` maps each `RestoreFailure` to a key of
`Settings.backup`, and `:216` renders that key through `t`. A reader looking for
"where the person is told the file is newer" opens `backup-card.tsx`; a reader
looking for "which code the refusal carries" opens `restore.ts`.

Nothing else in ADR-0062's clause moves. The refusal happens before decrypting,
which `readVersion` at `apps/web/src/lib/backup/restore.ts:50` (wrapping
`readBackupVersion` at `:52`) and the version guard at `:142-146` show, and the
person is told the file is from a newer version, which the map's first entry and
`Settings.backup.restoreErrorVersion` in `apps/web/messages/en.json` show.

## Consequences

- **The superseded words are printed from a fresh checkout.**
  `sed -n '137,139p' docs/design/adr/0062-*.md` prints the quoted clause, so a
  reader checks the quotation against the record's own bytes without opening a
  run.
- **The corrected claim is held by two files and two commands.** `sed -n
  '17,18p;145p' apps/web/src/lib/backup/restore.ts` prints the code's declaration
  and the throw; `sed -n '26,32p;216p'
  'apps/web/src/app/(app)/settings/_components/backup-card.tsx'` prints the map
  and its one render; and `rg -n 'RESTORE_MESSAGE_KEYS' apps/web/src` prints both
  sites and nothing else.
- **No accepted record is edited.** `git log --oneline -1 --
  docs/design/adr/0062-a-deleted-entry-leaves-a-tombstone-the-producers-read.md`
  prints the commit that wrote ADR-0062, not this change's commit, and `git show
  --stat HEAD -- docs/design/adr/0062-*.md` names no file: this change adds a
  record and an index row and edits neither ADR-0062 nor any other accepted
  record.
- **The index row is where a reader following ADR-0062's clause lands.**
  `rg -n '0069' docs/design/adr/README.md` prints it, and it names
  `RESTORE_MESSAGE_KEYS`, `restore.ts` and
  `Settings.backup.restoreErrorVersion`, which are the words the superseded
  clause is searched by.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh` runs the project's gates over the tree this record
  lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Editing ADR-0062, or renumbering the index.** The log is append-only; the
  correction is this record.
- **Moving the map into `restore.ts`.** The record corrects where a reader is
  sent, not where the copy lives: a component holding a code-to-key map is the
  tree's shape and no criterion of this change moves it.
