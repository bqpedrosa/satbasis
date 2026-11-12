# The gate reads coverage of the changed lines

Supersedes [0014](0014-verify-runs-the-changed-files-mutation-check.md).

Date: 2026-11-12

0014 put a changed-files Stryker pass at the end of `scripts/factory-verify.sh`
because a two-file run measured 160 s against a 900 s pass budget, and because the
rule the pass enforced — *a changed source carries a line no test executes* — is
the one the pull-request mutation jobs enforced. It also named what it was not:
"a diff touching twenty files across two packages is not measured here, and the
budget is what stands between it and the bound". That diff arrived.

## What it cost on 2026-11-09

Run 266 (`fix(core): report a wallet spend whose net figure could not be derived`),
`implement` attempt 1, killed at its bound: `21:54:11 → 22:34:16`, exactly
`timeoutSeconds = 2400` (`factory.toml:13`). From that run's stream
(`.factory/runs/266/evidence/implement-1.ndjson`):

```
turn 94   node scripts/mutation-changed.mjs     521 s
          … 72 surviving mutant(s) in packages\core\reports\mutation\pull-request.json
          apps/web: stryker exited 1; the verdict is read from the report
          no report at apps\web\reports\mutation\pull-request.json
          FAIL mutation-changed
turn 95   node scripts/mutation-changed.mjs     484 s   — the same failure, core mutated again
turn 96–104  stryker hand-run in apps/web to find out why
          22:25:13 DryRunExecutor Starting initial test run (vitest, "perTest" coverage analysis)
          22:30:20 ERROR DryRunExecutor Initial test run timed out!
          → no report → the gate reads "no report" → FAIL
          killed at the 40-minute bound
```

**16.8 minutes running the same gate twice** — `packages/core` cleared both times,
its 72 survivors reported and not blocking — and **about 23 minutes** spent making a
tool that produced no report produce one. The asymmetry is why this is urgent
rather than untidy: on CI each package is its own job on its own runner
(`mutation-pr-core` 30 minutes, `mutation-pr-web` 40), so a crash in the second
costs only the second. Locally one process mutates both in sequence, so the crash
costs the verdict *and* the first package's eight minutes — twice.

The rule itself was never the expensive part. The unit suite already answers it:
run 266's own summary was `Statements 99.36% (1560/1570)`, `Branches 96.3%
(548/569)`. Only Stryker's per-mutant instrumentation was being paid for, and
"survivors are reported, not blocking" is already this repository's decision.

## Decision

`scripts/factory-verify.sh` runs `node scripts/coverage-changed.mjs` last, in place
of `node scripts/mutation-changed.mjs`. The gate judges the working tree's changed
source under the package roots `scripts/lib/mutation-packages.json` already names,
read from the unit suites' istanbul report, and prints exactly one of three shapes:

| Line | When |
| --- | --- |
| `PASS coverage-changed` | every judged changed line is executed by the unit suite |
| `FAIL coverage-changed:<repository-relative source>:<line>` | one line per changed line no test executes — statement or branch — and here the line number **is** the stable key, because the defect is that line and nothing about it changes between attempts while the file does |
| `FAIL coverage-changed` | the gate could not produce a verdict at all: no merge base, a suite run that did not finish, no readable artifact, or an artifact no key of which is under this tree |

A run that judges nothing prints no line, because a gate that did not run must not
read as one that passed ([0011](0011-an-oracle-runs-or-is-withdrawn.md)).

**The judged set.** The tree's changed paths (`scripts/lib/changed-paths.mjs`:
`resolveBase`, `changedPaths`) restricted to `${entry.dir}/src/` for each entry of
`scripts/lib/mutation-packages.json` — `packages/core/src`, `apps/api/src`,
`apps/web/src` — minus test files (`*.test.ts(x)`, `*.spec.ts(x)`) and anything under
a `test`, `fixtures`, `__tests__` or `__fixtures__` segment. Lines come from
`changedLines` in the same module: the new side of each diff hunk, and every line
of an untracked file. `dir/src` is the repair's own wording; the file's `include`
regex stays what the mutation pass mutates, so the two selections cannot be read
as one list that drifted.

**The artifact, and why absence cannot pass.** Each package's unit run writes
`coverage/coverage-final.json` (`reporter: ["text", "json"]` in the three vitest
configs). `turbo.json` already declares `coverage/**` as `test:unit`'s output and
keys the task on the package's files plus `vitest.config.*`, so the gate asks turbo
for the artifact and reads what is on disk: a cache hit restores the bytes from the
content key (no suite runs), a miss runs the suite once, and an artifact absent or
left over from other bytes cannot pass as evidence
([0009](0009-verify-requires-current-mutation-evidence.md)). In a run the gate is
always the replay shape, because `factory-verify.sh` runs `pnpm test:unit` before
it. The gate runs only when the unit gate passed: a red suite would otherwise be
paid for twice and one fault would print two signatures.

`grep -n stryker scripts/factory-verify.sh` is empty after this change.

## The measurement

A scratch diff of one line in `packages/core/src/chain-state/identity.ts` and one
line in `apps/web/src/lib/db/source-kind.ts` — 266's package pair — at `da4e840`,
measured on this machine (Node v24.19.0):

| Run | Wall clock | What it paid for |
| --- | --- | --- |
| first | **106.9 s** | both unit suites, no cache entry: core 26 s, web ~1m43 with builds |
| repeat | **1,654 ms** | turbo replay: no suite runs |
| repeat | **1,618 ms** | turbo replay |

The command that reproduces it, run twice from the repository root — the first
call pays the suites, the second is the replay a run always gets:

    node scripts/coverage-changed.mjs da4e8406df35a32660b08173f71ccb880922acb8

**1.6 s** against the 2,400 s bound, and against 0014's two files at 160 s and run
266's two attempts at 521 s and 484 s. The cold figure is recorded beside it
because a reader deserves the number the gate can reach rather than assuming
seconds always: 106.9 s is still under a third of the 900 s the pass used to bound
itself at, and it is paid only when turbo has no entry for a judged package.

The same scratch diff is the check on the branch half of the rule. The web line is
a ternary the suite exercises; read as "any untaken arm on the line", the gate
would FAIL a line whose behaviour `source-kind`'s tests assert. It printed `PASS
coverage-changed`, because the rule is the stricter-to-trigger reading: a branch
fails the line only when **every** arm count is zero. A stale or absent artifact is
the other shape, and it prints `FAIL coverage-changed`, never `PASS`.

## What the gate can see

The gate judges lines of an instrumented file, and each package instruments only
what its unit suite owns. The reach relative to 0014's file list:

| Path | The gate | Why |
| --- | --- | --- |
| `apps/web/src/components/**` (except `ui`, the mock/query/theme providers and tests) | **newly judged** | web's unit report instruments `src/components`; 0014's `include` never named it |
| the rest of `apps/web/src/hooks/**` and `src/lib/**` | judged | instrumented, as before |
| `packages/core/src/**` except `index.ts`, `contract/**`, `fixtures/**`, `test/**` | judged, per line | core's report excludes those |
| `apps/api/src/features/**`, `src/lib/**` except `env.ts` and `lib/types.ts` | judged, per line | api's report excludes those |
| `apps/web/src/app/**` | **silenced** | `apps/web/vitest.config.mts` excludes `src/app/**`; a route's own components are Playwright's oracle |
| barrels (`src/**/index.ts`), `apps/api/src/server.ts`, `apps/api/src/lib/types.ts` | **silenced** | excluded from the unit report |

A judged file the report does not carry is silent rather than a failure: failing it
would red every route-component and every barrel change, covered or not. Widening
`coverage.include` to carry them instead moves each package's 80 % statement and
branch thresholds onto files with no unit tests, which would red `pnpm test:unit`
for every later change — the gate people learn to skip. That is why this record
states the reach and not a wider instrument.

## What this withdraws, in writing

- `mutation-pr-<package>` no longer gates a pull request.
  `.github/workflows/mutation-pr-{run,core,api,web}.yml` and the three
  `.github/scripts` files only they used (`select-changed-mutation-files.mjs`,
  `check-mutation-no-coverage.mjs`, `report-pr-mutants.mjs`) are deleted, and the
  pin `scripts/mutation-evidence.test.mjs` held over the caller files goes with
  them. [0003](0003-consolidated-pull-request-checks.md)'s `mutation-pr` sentence is
  withdrawn here; 0003 is not edited.
- The sentence inherited through 0009, 0010 and 0014 that a green `verify` means a
  pull request cannot be refused for mutation is withdrawn: this rule is the run's.
- `CONTRIBUTING.md` §3.2 and §8.5 and `docs/agents/test-strategy.md` state the new
  rule, name this record, and say in as many words that a person's `pnpm verify`,
  CI's `checks` job and `.githooks/pre-push` do not run it.
- The per-file uncovered-mutant debt `CONTRIBUTING.md` §8.5 stated is replaced by
  the per-line rule, not kept beside it.

**What remains.** Mutation is still an oracle, just not a per-change gate:
`pnpm test:mutation` (each package's `stryker.config.json`, `thresholds.break`
unchanged and never lowered), the weekly `mutation.yml` on the default branch,
`node scripts/mutation-changed.mjs` as the on-demand changed-files pass, and
`pnpm check:mutation-evidence` to have a report judged against the tree without
paying for a run. Survivors are still reported, not blocking.

## Consequences

- A run no longer pays a Stryker run for a rule the unit suite already answers, and
  run 266's shape is answered in 1.6 s where it cost 16.8 minutes of gate and about
  23 minutes of investigation.
- A changed line no unit test executes fails where the run can repair it, with the
  line named. The change either adds a test at the seam or stops touching that line.
- The evidence is the artifact under each package's git-ignored `coverage/`
  directory, read through turbo, and the gate's own tests:
  `scripts/lib/coverage-changed.test.mjs` and `scripts/coverage-changed.test.mjs`,
  run by `pnpm test:scripts` inside `pnpm lint`.
- The blind spot above is real and is stated where the rule is stated. A change
  confined to `apps/web/src/app/**`, a barrel or `apps/api/src/server.ts` is judged
  by the review and the integration suite, not by this gate.
- Reversal: if the unit report grows a per-line view the gate cannot read, or a
  reported line proves untrustworthy, this decision is superseded again by a record
  that names it; 0014 is not edited, and this record is what a reader of it is sent
  to.
