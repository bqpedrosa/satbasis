# Mutation testing is removed from this repository

Date: 2026-11-23

Supersedes [0009](0009-verify-requires-current-mutation-evidence.md),
[0010](0010-the-loop-runs-no-mutation.md),
[0014](0014-verify-runs-the-changed-files-mutation-check.md),
[0015](0015-the-gate-reads-coverage-of-the-changed-lines.md) and
[0018](0018-a-module-with-no-mutable-node-owes-no-mutation-evidence.md), and
[0011](0011-an-oracle-runs-or-is-withdrawn.md) for the mutation workflows it
records as switched off.

A person decided that Stryker leaves this repository completely: no dependency, no
script, no workflow, no config, no gate, and no document that still states
mutation testing as part of the standard.

The five mutation records among them are one argument that moved a single rule
four times. 0009 put a report check into verify; 0010 removed it because the run
it demanded was a whole-package Stryker pass inside a stage the engine bounds;
0014 put the changed-files pass back; 0015 replaced that pass with coverage of the
changed lines read from the unit suites' istanbul report, and left mutation as a
weekly report and an on-demand command; 0018 narrowed the evidence rule for a
module whose statements are all types. The rule that survived 0015 is the
coverage one, and it never needed the runner: on 0015's own two-file scratch diff
the coverage gate answered in 1.6 s on a turbo replay and 106.9 s cold where the
Stryker pass took 160 s to answer the same question, and run 266 spent 16.8
minutes running the gate twice over in an attempt its bound killed.

## Decision

**Nothing mutates.** `@stryker-mutator/core` and `@stryker-mutator/vitest-runner`
leave all three packages, `test:mutation` leaves each `package.json`, the
`test:mutation` turbo task and the root script go with them, and `pnpm install`
drops the 109 packages the runner carried. Nine per-package configs leave the
tree — `stryker.config.json`, `stryker.pull-request.config.json` and
`vitest.stryker.config.mts` in each of `packages/core`, `apps/api` and
`apps/web` — and the scripts and workflow files this record names go with them.

**Nothing judges a report.** `scripts/mutation-evidence.mjs`,
`scripts/lib/mutation-evidence.mjs`, `scripts/mutation-changed.mjs`,
`scripts/lib/mutation-changed.mjs` and the three tests that pinned them are
deleted, and `pnpm check:mutation-evidence` leaves the root scripts with them. A
report was evidence only because a command read it, and the command exists to
judge a run that no longer happens.

**No workflow carries it.** `.github/workflows/mutation.yml` is deleted, and
`.github/scripts/check-mutation-controls.mjs` with it: the schedule was the
report's carrier and the controls script was its reader. The schedule was also
cancelling on `master` and reddening the trunk guard, which the guard did not ask
for. `CONTRIBUTING.md` §3.2 states one weekly pass again — the security one — and
`.github/workflows/ci.yml`, `.github/CODEOWNERS` and `.gitignore` lose the
sentences and entries that named the deleted files.

**The changed-lines coverage gate is the whole of the per-change rule.**
`scripts/factory-verify.sh` still runs `node scripts/coverage-changed.mjs` last,
with the three print shapes 0015 decided, and the gate still runs only when the
unit gate passed. Its scope list is now `scripts/lib/coverage-packages.json`,
holding each package's `package` and `dir` and nothing else: the `include`,
`exclude` and `slug` fields described the mutant selection the deleted pass shared
the file with, so a JSON file with one reader became that reader's list rather
than a record of a selection nothing applies. The gate is still the run's, and no
pull request, hook or draft gate runs it.

## What this withdraws, in writing

- 0011's record of the mutation workflows as `disabled_manually`, and its
  consequence that an oracle is either firing or withdrawn: this is the
  withdrawal. 0011's other decisions — lint fails on a warning, `pnpm security`
  stays weekly, a test file's repetition is the review's — stand, and 0011 is not
  edited.
- 0003's `mutation-pr` sentence was withdrawn by 0015, and the sentence beside
  it names `mutation.yml` as a weekly pass. Both names are gone from the tree,
  and 0003 is not edited.
- [0026](../../design/adr/0026-chain-state-is-derived.md) says the chain-state
  port sits in a module `packages/core/stryker.config.json` excludes from
  mutation, and that `check:mutation-evidence` would otherwise name it. Both
  names are gone and the port's placement is unaffected: it is a barrel, and a
  barrel owes no mutant whether a config excludes it or nothing mutates at all.
- [0064](../../design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md)
  records the weekly `mutation.yml` pass as untouched beside the guard. What it
  decided about the guard stands; the pass it left alone is deleted here.
- `CONTRIBUTING.md` §8.5's `Mutation` bullet, §3.2's weekly mutation sentence and
  `docs/agents/test-strategy.md`'s fourth and fifth steps, its mutation oracle row
  and the five rules that governed a run: the floor, `ignoreStatic`, the runner
  pin, the on-demand changed-files command and the type-only exemption.

**What is lost, stated plainly.** No oracle now answers "which behaviour exists in
the code that no test asserts". Coverage says what executes, not what is asserted,
and the criteria list says what was asked for; the design-context review is the
only oracle for a requirement nobody implemented, and it was never the oracle for
this one. A line a test executes and asserts nothing about is visible to nobody
now.

**What stays, and why.** [0016](0016-the-upgrades-null-source-test-keeps-its-one-equivalent-mutant.md)
and [0054](../../design/adr/0054-a-query-is-invalidated-when-the-store-it-reads-changed.md)
keep their surviving-mutant evidence: both are measurements recorded about code
that still exists, they state no rule anything is held to, and an accepted record
is not edited. The three packages still pin `vitest` to 4.1.11, and the reason
that pin was taken — the runner could not activate runtime mutants under vitest 5
— is gone with the runner. Nothing holds the pin, and nothing here moves it: a
change that raises it has no ADR evidence to satisfy, which is a decision for that
change rather than one taken by this record.

## Consequences

- `pnpm install` leaves `pnpm-lock.yaml` 1,106 lines lighter with no additions,
  and `pnpm verify` runs what it ran before minus nothing: mutation was never part
  of it.
- A package added later owes no mutation config, no entry in a packages list and
  no workflow, because no list has a second reader.
- The standard states no mutation floor, no survivor report and no evidence rule,
  and nothing in `CONTRIBUTING.md` is left with no oracle: the changed-lines rule
  keeps `scripts/coverage-changed.mjs` in the factory's verify, and the rules the
  runner decided are withdrawn rather than left stated.
