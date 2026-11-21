# verify runs the changed-files mutation check

Supersedes [0010](0010-the-loop-runs-no-mutation.md).

0010 removed the mutation check from `scripts/factory-verify.sh` because the run
it demanded was a whole-package Stryker run inside a stage the engine bounds at
`timeoutSeconds` (2,400 s here). Run 186 was killed at that bound with sixteen
`apps/web` sources instrumented in place, and run 225 spent 1,680 s of its 2,400 s
the same way. Its Decision said, in as many words, that

> `scripts/factory-verify.sh` runs no mutation evidence check, and no stage of a
> run makes a Stryker run.

and made that conditional on the pull-request workflows being enabled, which on
2026-10-23 they were not. Its Reversal clause is the door this record walks
through: "either the check returns to verify, or a cheaper rule replaces it".

Two things changed, and both are load-bearing.

**The workflows are on.** `gh workflow list --all` on 2026-11-07 reports `CI`,
`Security`, `Mutation`, `Mutation (api)`, `Mutation (core)`, `Mutation (changed
files)` and `Mutation (web)` all `active`, where 0010 recorded `disabled_manually`
for every pull-request workflow in the repository. Its precondition holds.

**The price 0010 measured was the whole-package run, and CI does not run that.**
`.github/scripts/select-changed-mutation-files.mjs` selects the files the pull
request changed, and the workflow mutates only those. That is a different order of
cost, and it had never been priced here.

## The measurement

On this machine, on a working tree whose only mutable change is a one-line touch
of two core parsers:

    pnpm --filter @zk-sats/core exec stryker run stryker.pull-request.config.json \
      --mutate "src/coinbase-csv/parse-coinbase-csv.ts,src/strike-csv/parse-strike-csv.ts"

- package `@zk-sats/core`; 2 files of the 123 the config matches
- 649 mutants instrumented; 24 of them `NoCoverage` — 16 in the coinbase parser
  and 8 in the strike parser, which is the debt PR #311 tripped over on two files
  it touched
- **148 s** on an earlier run of that command, and **152 s** ("Done in 2 minutes and
  32 seconds") on a repeat; exit code 0 either way — both pull-request configs
  carry `thresholds.break: null` — and the
  report was written under `packages/core/reports/mutation/`, which `.gitignore`
  excludes, as it excludes every package's report directory
- the tree came back byte-identical: `git status --porcelain` named only the two
  touched files afterwards, a `git grep` for Stryker's mutant-activation marker
  found nothing, and neither `.stryker-tmp` nor a `stryker-setup-*.js` was left
  behind

Through the pass itself, which runs Stryker's entry directly, the same two files
cost **160 s** on this run (Stryker's own report: 2 minutes and 32 seconds); an
earlier run of the same pass measured 115 s. A one-file change in `apps/web`
(`src/lib/db/replace.ts`, 15 mutants, none `NoCoverage`) printed
`PASS mutation-changed` and exited 0 in **281 s**. A later run of that same
selection printed `FAIL mutation-changed` when web's own dry run hit Stryker's
five-minute cap: the pass declined to judge rather than passing on a report it
could not trust, which is the shape a failure without a file name means.

A full `bash scripts/factory-verify.sh` on the delivery's own tree costs **208 s**
and **281 s** on two cold Playwright builds (an earlier run measured 92 s warm)
and prints no mutation line, because that tree changes no mutable source.
Together that is 441 s at the slower of the two, against `factory.toml`'s 2,400 s.
The runs are in the git-ignored `.factory/312/`.

The pass bounds itself at **900 s** for all selected packages together, so a diff
wide enough to outgrow the budget fails clean with `FAIL mutation-changed` rather
than being cut off at the stage bound with Stryker mid-instrumentation. The cost
grows with the diff, not with the change: this number is for two files. A diff
touching twenty files across two packages is not measured here, and the budget is
what stands between it and the bound.

## Running the pass in place, and what that costs

Stryker cannot run in sandbox mode in this repository, and the pass therefore runs
in place (`inPlace: true`, as both pull-request configs already had).

Stryker 10's `run` command exposes `--inPlace` with no negation, so
`inPlace: false` can be asked for only in a config file — and a config that does
so dies before a single mutant:

    TypeError: ts.parseConfigFileTextToJson is not a function
      (… raised inside @stryker-mutator/core's sandbox preprocessor)

`packages/core` pins `typescript` to `^7` (7.0.2), which no longer ships the legacy
API that `TSConfigPreprocessor` calls on the non-in-place path. The probe's log,
git-ignored at `.factory/probe/sandbox-core.log`, shows it left the tree clean.

In place, a run rewrites more of the tree than the files it mutates: Stryker
prepends `// @ts-nocheck` to every file its type-check program loads — 104 files
for the two-file run above — and restores them from `.stryker-tmp/backup-*` when it
finishes. A run killed before that leaves the blanket behind. So the pass snapshots
the bytes of every source file the package could rewrite (`.ts`, `.tsx`, `.mts`,
`.cts`, `.js`, `.jsx`, excluding the package's build, report and `node_modules`
directories), restores them in a `finally` and on `SIGINT`/`SIGTERM`, removes the
run's scratch (`.stryker-tmp`, `stryker-setup-*.js`), and treats a restore that
does not come back byte-identical as `FAIL mutation-changed`.

**The limit, stated rather than papered over:** an out-of-band hard kill of the
pass itself — `taskkill /F`, a crash, a machine going down — between instrumentation
and restore leaves the tree instrumented, and the factory's census refuses an
instrumented tree (dark-factory ADR-0019; instrumenter output in an added line
refuses a change unless the project turns that rule off). The 900 s budget is what
keeps the engine's 2,400 s bound from being the thing that cuts the pass off, and
the `finally` covers every failure the process survives.

## Decision

`scripts/factory-verify.sh` runs `scripts/mutation-changed.mjs` after its other
gates. The pass prints exactly one of three shapes, and never both kinds for one
run:

| Line | When |
| --- | --- |
| `PASS mutation-changed` | every selected package ran, its report is current and covers the selection, and no file carries a mutant no test executed |
| `FAIL mutation-changed:<repository-relative source>` | one line per file carrying at least one such mutant — never a line number, an error message or a count, and one line however many mutants the file carries |
| `FAIL mutation-changed` | the pass could not produce a trustworthy verdict: no merge base, no runner, no report, a report that misses a selected file or was written from other bytes, its own budget, or a restore that did not verify |

A delivery that changes no mutable source prints none of them, because a gate that
did not run must not read as one that passed
([0011](0011-an-oracle-runs-or-is-withdrawn.md)). The selection is the working
tree's — the tracked diff against the merge base plus untracked files, because
`verify` judges the files on disk (§3.2) — and it is read from the same
`scripts/lib/changed-paths.mjs` and `scripts/lib/mutation-packages.json` the
person's command reads, so a report cannot be judged two ways
([0009](0009-verify-requires-current-mutation-evidence.md)).

The verdict is the report's, never `stryker run`'s exit code. A completed run on
this machine has been followed by a failing `taskkill /pid … /T /F` cleanup
(`code 3221225794`) with the report written and the tree restored; reading the exit
code would red a clean tree intermittently, which is the gate people learn to skip.
A `Survived` mutant is printed as an indented diagnostic — at most ten, with a
count of the rest — and never fails the pass.

**What a failure means.** `FAIL mutation-changed:<file>` is not a low score and not
a surviving mutant: it is a line in that file that no test executed. The change
either adds a test at the seam, or it stops touching that file. The rule is per
file rather than per introduced line — the same rule CI's
`check-mutation-no-coverage.mjs` applies — so touching a file opts in its whole
uncovered-mutant debt, which is what `CONTRIBUTING.md` §8.5 now states.

`pnpm check:mutation-evidence` stays, and the two are not alternatives: the pass is
what a run makes, and the command is what a person runs against their own tree when
they want a report judged without paying for a Stryker run.

## Consequences

- A line no test executes stops inside `verify`, where the run can repair it,
  instead of being delivered and refused by CI afterwards. That is the defect this
  record is for: a run whose verify, review and pull request were green, refused by
  `changed / Mutation (changed, core)`.
- A file that already carries uncovered mutants now fails a change that touches it.
  Two core parsers carried 24 between them at the time of the measurement, so a
  change should not open a file it has no reason to open. Paying that debt is the
  only way to touch them without failing.
- `verify` gets slower by the changed-files run, for changes that touch mutable
  source only. The budget, not the engine's bound, is the ceiling.
- Sandbox mode is real deferred work and it is upstream's: Stryker's non-in-place
  path calls a TypeScript 7 API that no longer exists. When it is fixed, the pass
  can stop snapshotting and restoring.
- Reversal: if the budget proves too tight for real diffs, this decision is
  superseded again — by a cached report read per run rather than a Stryker run per
  attempt, which is 0010's own named alternative. 0010 is not edited; this record
  is what a reader of it is sent to.
