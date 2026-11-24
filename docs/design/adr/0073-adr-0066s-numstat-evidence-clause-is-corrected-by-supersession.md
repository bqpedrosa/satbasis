# ADR-0073: ADR-0066's numstat evidence clause is corrected by supersession

- Status: Accepted
- Date: 2026-11-24
- Issues: #448
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0066 (the record whose
  evidence command this one supersedes), ADR-0063 (the corrective shape this
  record copies) and `git`'s own reading of `diff --numstat` and `show --stat`
- Supersedes: one evidence command of ADR-0066. Nothing in ADR-0066 is edited, and
  no rule it states moves.

  1. ADR-0066 §Consequences
     (`docs/design/adr/0066-the-hsts-and-trusted-types-pointer-is-corrected-by-supersession.md:133-137`):

     > - **No accepted record is edited.** `git diff --numstat --
     >   docs/design/adr/0059-*.md docs/design/adr/0065-*.md` prints nothing, the
     >   index gains one row, and no behaviour, store, schema version, route, copy
     >   or backup member changes …

     "`git diff --numstat -- docs/design/adr/0059-*.md
     docs/design/adr/0065-*.md` prints nothing" is displaced by §Decision's "The
     claim is read off HEAD's own commit". The claim it makes — no accepted record
     is edited — stands, and so does every other clause of the bullet.

## Context

`git diff` with no revision compares the working tree with the index. A change
that edited an accepted record and committed it leaves both empty, so
`git diff --numstat` prints nothing whether or not the change touched those
records. The command cannot fail for the case it is offered as evidence against,
which is what `docs/design/adr/README.md`'s rule — §Consequences must name
evidence a reader can open — refuses: evidence that answers the same way for the
breach and for its absence proves nothing.

ADR-0063 wrote the same bullet with the same command
(`docs/design/adr/0063-two-evidence-clauses-are-corrected-by-supersession.md:147`);
ADR-0066 copied it. Only ADR-0066's clause is named by the finding and by this
change's criteria, so only it is superseded here.

## Decision

### The claim is read off HEAD's own commit

The command that answers "did this change edit an accepted record" is one that
names the commit the change delivers, not the worktree:

```bash
git show --stat HEAD -- docs/design/adr/0059-*.md docs/design/adr/0065-*.md
```

On a fresh checkout of the change's HEAD it prints no `docs/design/adr/0059-*.md`
or `docs/design/adr/0065-*.md` file, because the commit that carries the change
does not touch either record; a change that edited one would print it as a
changed file beside the commit header. `git show --stat HEAD` with no pathspec is
the same check widened to the whole change: the file list names the records the
change adds and
`docs/design/adr/README.md`, and no accepted record among them. For a reader who
wants the record's own author, `git log --oneline -1 --
docs/design/adr/0059-the-origin-runs-only-what-a-per-request-nonce-names.md`
prints the commit that wrote it, which is not this change's commit.

Nothing else in ADR-0066's bullet moves: the index gains one row per record the
change adds, and no behaviour, store, schema version, route, copy or backup member
changes.

## Consequences

- **The superseded command is printed from a fresh checkout.** `sed -n '133,137p'
  docs/design/adr/0066-*.md` prints it, so a reader checks the quotation against
  the record's own bytes without opening a run.
- **The corrected claim is held by two commands a clean checkout answers.**
  `git show --stat HEAD -- docs/design/adr/0059-*.md docs/design/adr/0065-*.md`
  names no file of those records, and `git show --stat HEAD` names the change's
  own files — the added records and the index row — and no accepted record. Both
  run on a fresh checkout of the branch, with no run directory.
- **The command fails for the breach it is evidence against.** A change that
  edits an accepted record prints that path in `git show --stat HEAD`'s file
  list, so the command distinguishes the two cases where `git diff --numstat`
  could not.
- **No accepted record is edited.** `git log --oneline -1 --
  docs/design/adr/0066-the-hsts-and-trusted-types-pointer-is-corrected-by-supersession.md`
  prints the commit that wrote ADR-0066, not this change's commit.
- **The index row is where a reader following ADR-0066's evidence lands.**
  `rg -n '0073' docs/design/adr/README.md` prints it, and it names
  `git show --stat HEAD` and ADR-0066, which are the words the superseded clause
  is searched by.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh` runs the project's gates over the tree this record
  lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Editing ADR-0066 or ADR-0063, or renumbering the index.** The log is
  append-only; the correction is this record. ADR-0063's copy of the command is
  not named by this change's criteria, so it stands as written.
- **Changing what the bullet claims.** The claim — no accepted record is edited —
  is right; only the command offered as its evidence was not.
