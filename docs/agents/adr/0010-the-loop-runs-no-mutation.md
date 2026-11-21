# The loop runs no mutation

Supersedes [0009](0009-verify-requires-current-mutation-evidence.md).

0009 put `pnpm check:mutation-evidence` into `scripts/factory-verify.sh` so a run
could not reach review with its mutation report unread, and it kept the Stryker
run where `docs/agents/test-strategy.md` had put it: in the implement stage.
Those two halves only work together, and the second one is the expensive one. The
evidence check fails when a changed source has no report, so the stage that meets
the check has to produce the report, which means a Stryker run inside a stage the
engine bounds at `timeoutSeconds` (2,400 s here) — and the changed-files run it
must produce is the same one `mutation-pr-web.yml` allows 40 minutes for.

Two runs show the price. Run 186 was killed at the bound with Stryker
instrumenting 16 `apps/web` sources in place and `// @ts-nocheck` written across
234 files (`implement:timeout` in `factory ledger`). Run 225 spent 1,680 s of its
2,400 s the same way, instrumenting `apps/web/src` in place (`"inPlace": true`,
`"mutate": ["src/**/*.ts", "src/**/*.tsx"]`) and transiently blanketing 246 files
with `// @ts-nocheck` before reverting them. Neither run produced a wrong tree;
both spent the change's budget on its audit, and the second one was close to the
bound with nothing left for a review loop-back.

0009's argument also rested on a premise that is no longer true: it said "the
workflows do not start on a draft". `ci.yml` is the workflow with the draft
filter (`if: github.event.pull_request.draft == false`); the three
`mutation-pr-<package>` callers carry none, so the changed-files run and its gate
start on the draft the run delivers, before the pull request leaves draft.

## Decision

`scripts/factory-verify.sh` runs no mutation evidence check, and no stage of a run
makes a Stryker run. The oracle for behaviour no test asserts is
`mutation-pr-<package>`: it mutates the changed files and fails the job when
changed code is executed by no test, on every pull request that touches a
mutated package, drafts included.

**This decision is conditional on those workflows being enabled, and on
2026-10-23 they are not.** Every pull-request workflow in this repository —
`ci.yml`, `mutation-pr-api.yml`, `mutation-pr-core.yml`, `mutation-pr-web.yml`,
`mutation.yml` and `security.yml` — reads `disabled_manually` in the repository's
workflow state, and only the Dependabot updates workflow is active. Until they
are enabled, nothing runs the changed-files mutation, so the class 0009 was
written for is enforced by the person marking a change ready or by nobody. The
check is removed anyway, because the alternative it forces is a stage that
spends its bound on Stryker — but no one should read this record as a claim that
a gate is firing.

`pnpm check:mutation-evidence` stays as a command. It is what a person runs
against their own tree when they want the report judged — a changed source with
no report, a report written from another tree, a mutant no test executes — and
nothing in the loop calls it.

The factory's own half is not this repository's to write: its ledger asks the
implement prompt to forbid the mutation runner. This record removes the demand
that made a stage reach for it.

## Consequences

- The report is read after the patch is committed, not before: a red mutation job
  appears on the draft, and the person marking the change ready is the reader
  (§3.2). 0009 bought earliness and paid for it with a stage; this record decides
  the price was wrong.
- **What is lost, stated plainly:** nothing in the loop fails a diff whose changed
  code no test executes, and while the workflows are disabled nothing outside the
  loop does either. A person running `pnpm test:mutation` and then
  `pnpm check:mutation-evidence` is the whole of it until the workflows are
  enabled.
- `scripts/lib/mutation-evidence.mjs`, `scripts/mutation-evidence.mjs`, its tests
  and `.github/scripts/check-mutation-no-coverage.mjs` all stay. CI reads the
  library, a person reads the script, and the pinning test still holds the
  workflows to `scripts/lib/mutation-packages.json`.
- A stale sentence in an accepted record is what a superseding record is for, so
  [ADR-0026](../../design/adr/0026-chain-state-is-derived.md) still describes the
  barrel rule in terms of the command, which still exists, and #197 still owns
  giving a type-only module a rule there.
- Reversal: if a merged change reaches `master` with a changed line no test
  executes, this decision is superseded again — either the check returns to
  verify, or a cheaper rule replaces it: one report read per run, cached, rather
  than one Stryker run per attempt. Enabling the pull-request workflows is the
  precondition, not a reversal: `gh workflow enable mutation-pr-web.yml` (and its
  two siblings) is a settings change, and it is the maintainer's.
