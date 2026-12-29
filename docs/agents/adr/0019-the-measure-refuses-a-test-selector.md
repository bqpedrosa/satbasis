# The measure refuses a test selector

Date: 2026-11-20

Issue #455 asked whether change-scoped test selection cuts the agent cycle time or
only the bill, and said the first deliverable is a measurement rather than a
selector. This is that measurement, and its answer is no: **the unit suite is not
the cycle, and the saving the rule would win is not available to the run at all,
because the run's last gate reads the whole suite's coverage artifact.**

Two scripts are the record, and every figure below is one of their lines:

    node scripts/measure-cycle.mjs .factory/runs     # the cycle and what verify costs
    node scripts/selection-miss.mjs .factory/runs    # what the rule would have skipped
The rule itself is `scripts/lib/test-selection.mjs`, with
`scripts/selection-miss.test.mjs` pinning that the measure catches a miss when the
window has one. Nothing is wired to it: there is no `pnpm test:changed`,
`scripts/factory-verify.sh` and `.githooks/pre-push` are untouched, and the unit
gate still runs the whole suite.

## Decision

No selector is adopted. The conservatism rule stays written and measured so a later
reader inherits it rather than re-deriving it, and the two commands above are how
the question is asked again.

## The baseline

`node scripts/measure-cycle.mjs .factory/runs` over the 104 run records this
checkout holds, 2026-10-16 … 2026-11-20:

| Figure | Value |
| --- | --- |
| verify attempts | 226 timed (25 more recorded with no clock), 47 skipped |
| verify attempts per run | median 2, mean 2.17 |
| one verify attempt | **median 2.1 min**, mean 2.8 min, p90 5.4 min, p25 1.6 min |
| verify minutes across the window | 633.3 |
| dispatch → landing (`createdAt` → `updatedAt`) | **median 88.8 min**, p25 44.7 min, p75 769.8 min, n=96 |
| verify's share of the cycle | **median 4.4%**, p90 24.6% |
| verify's share of the recorded stage time | median 12%, p90 26.4% |
| recorded stage time's share of the cycle | median 83.6%, p90 116.7% |

The cycle is the engine's own `status.json` bound, so it carries the human gates and
the runs a person left open: p75 at 769.8 min is the tail of runs that sat for days,
and it is why the median is the figure used here rather than the mean.

**The ticket's 82 min / p25 36 min over 57 runs does not reproduce.** The record for
that measurement is not on disk — the window, its filter and its 57 runs are named
nowhere in `.factory/` — so it cannot be repeated as stated. What the records this
checkout holds say, from the one command that can be restricted to a date:

    node scripts/measure-cycle.mjs .factory/runs --since 2026-10-19
    → runs 96, cycle n=88, median 82.8 min, p25 44.7 min, p75 304 min

The median reproduces (82.8 min; 88.8 min over all 96 runs with a clock). The p25
does not: 44.7 min against the quoted 36. And the 57-run window the ticket names
cannot be identified from the records at all, so a reading drawn from it cannot be
checked. The baseline the ticket starts from is sound about the median and cannot
confirm the lower quartile or the sample it was drawn from;
`scripts/measure-cycle.mjs --since` is what makes the next reading repeatable.

## What a verify attempt costs, per gate

One local sample each, on the tree at `c3c9e04` with `node_modules` installed by
`pnpm install --frozen-lockfile`, timed with `date +%s%3N` around each command in
`scripts/factory-verify.sh`'s order, on Windows (MINGW64_NT-10.0-26300), 12 CPUs,
Node v24.19.0, pnpm 12.4.2. The gate list is the one the script runs once #454 lands
(`0741157`): lint, typecheck, build, unit, scenario, coverage-changed. **One run on
one host is one sample**, and the cold numbers are the ones a run pays: a run's
worktree holds bytes turbo has not seen.

| Gate | Command timed | Cold | Replay |
| --- | --- | --- | --- |
| lint | `pnpm lint` | **42.3 s** | 42.3 s (no turbo task) |
| typecheck | `pnpm exec turbo run typecheck --force` | **12.4 s** | 3.1 s |
| build | `pnpm exec turbo run build --force` | **29.3 s** | replayed |
| unit | `pnpm exec turbo run test:unit --force` | **161.1 s** | 2.0 s |
| scenario | `PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test` | **116.6 s** (92 specs, 1.9 min, on the build above) | 116.6 s |
| coverage-changed | `node scripts/coverage-changed.mjs HEAD~1` | **2.3 s** | 2.4 s |

Cold verify is 364.0 s — lint, typecheck, build, unit, 92 specs and the coverage
gate — and the unit gate's **161.1 s is 44% of it**. Inside the unit gate the three
suites run in parallel and the wall clock is the slowest: web 152.8 s, core 50.2 s,
api 13.1 s (the `Duration` lines of the same run).

So verify is 44% unit suite by wall clock, and verify is 4.4% of the cycle: **the
whole unit gate is at most 1.9% of a run** — 88.8 min × 4.4% × 44% ≈ 1.7 min. A rule
that selected nothing at all would shorten the median cycle by under two minutes out
of eighty-nine. That is the wall-clock answer the ticket asked for, and it is the
answer before the rule's correctness is considered.

## Why the saving is not available anyway

A subset does not just cost less; it stops the run's own last gate from working.

The three vitest configs enable v8 coverage with 80% statement and branch thresholds,
and `scripts/factory-verify.sh` runs `node scripts/coverage-changed.mjs` after the
unit gate to read `coverage/coverage-final.json` — the artifact that same suite
wrote ([0015](0015-the-gate-reads-coverage-of-the-changed-lines.md)). Measured on
this tree:

    pnpm --filter @zk-sats/web exec vitest run src/lib/formatters.test.ts
    → 7.1 s, exit 1
      Statements   : 12.78% ( 225/1760 )
      ERROR: Coverage for statements (12.78%) does not meet global threshold (80%)

Seven seconds against 152.8 s is the saving. The exit code is the cost: one file is
12.78% of the instrumented tree, so a narrowed artifact either fails the thresholds
or has to have them switched off, and either way it marks every line of every
unselected module as unexecuted — `FAIL coverage-changed:<file>:<line>` on a change
that is fine. Adopting a selector therefore means one of three things, none of which
this ticket is allowed to decide on its own: pay the full suite anyway for the
artifact, withdraw 0015's gate, or judge changed lines from a selection rather than
from a run. The middle one would trade a defect oracle for a two-minute saving on an
eighty-nine-minute cycle.

## The conservatism rule

`scripts/lib/test-selection.mjs` maps a changed-file set to the unit tests that must
run: a test runs when it reaches a changed module by imports, transitively, resolved
through the relative path, the `@/` alias, and each workspace package's own `exports`
subpaths; a changed test runs itself. It widens to **every** test rather than to a
shorter list in four cases, and the widening is why a *missing* record is never
evidence that nothing can break:

| Widens on | What it is | Why the record cannot narrow |
| --- | --- | --- |
| a missing dependency record | a module the scan could not read, a specifier it could not resolve, an `import()`/`require()` whose target is computed, a changed source the scan never saw | the reach set is an under-approximation, so a changed module could sit behind the hole |
| a shared path | a barrel (`index.ts`), `vitest.config`/`vitest.setup`/`vitest.shared`, or anything under `test/`, `fixtures/`, `mocks/`, `contract/` | many tests read it without naming it one by one |
| a package root | any changed path outside a package's `src/` | no test imports it, and its effect is not something an import graph describes |
| a null record | one test whose closure carries any of the above | one unknown is enough to make the whole selection unsound |

A documentation change (`docs/**`, `*.md`) is ignored rather than widened: it is not
a module any test reads, and counting it would widen nearly every run.

On this tree the rule widens more often than it narrows, and the reason is not the
rule's shape but the code's: 31 of 61 judged runs widen, 51 changed paths by package
root and 39 by a shared path, because a run's diff routinely touches a config, a
barrel or a helper beside the source it changed.

## The miss measure

`node scripts/selection-miss.mjs .factory/runs` judges a run only when its changed
files (`diff.patch`) and its unit-suite verdict (`evidence/verify-*.log`) are both
recorded, and counts the runs it cannot judge rather than dropping them. The
dependency record is today's import graph, so a changed path today's tree no longer
holds counts as a missing record and widens — the direction that cannot flatter the
rule.

| Figure | Value |
| --- | --- |
| judged runs | 61 of 104 |
| unjudged | no `diff.patch` 18, no verify log 17, no unit verdict 8 |
| selection is the whole suite | 31 of 61 |
| selection is a subset | 14 of 61 |
| selection is empty | 16 of 61 — all 16 documentation-only; no source change was left with no test |
| median share of unit test files skipped, subset runs | 99.4% of 158 |
| **failing unit tests the rule would have skipped** | **0 of 61 judged** |

**The window cannot settle it, and 0 of 61 is not evidence.** Of the 175 recorded
verify logs, five carry a `FAIL` line and all ten of those lines are Playwright specs
(`scenario 10`); the unit gate passed in all 154 attempts that reached it. A window
in which the unit suite never failed contains no case a selection rule could have
missed, so it can neither convict nor clear one. The measure is not the thin part:
`scripts/selection-miss.test.mjs` plants a run whose unit failure sits on a file the
rule skips and asserts it is counted. The record is what the window lacks.

## Compute saved, reported separately

Never the justification, and not small: 633.3 verify minutes across the window, of
which the unit gate's 44% is about 279 minutes, and the subset runs would have skipped
99.4% of the test files. That is the bill. It is not the wait, and the wait is what
the ticket is about.

## What would reopen this

- A window with at least one unit-gate failure in its verify logs, so the miss rate
  has a denominator that is not zero. Until then any selector lands unmeasured.
- A cycle in which verify is a materially larger share than 4.4%, or a unit gate that
  is materially more than 1.7 minutes of the median.
- A coverage rule that judges the changed lines from something other than a
  whole-suite artifact, which would make the saving available at all. That is a
  decision about
  [0015](0015-the-gate-reads-coverage-of-the-changed-lines.md), not about selection,
  and it needs its own record.

## Consequences

- `pnpm test:unit` stays the run's unit gate, `scripts/factory-verify.sh` is
  unchanged, and `.githooks/pre-push` keeps running the same `pnpm verify`.
- Two commands are added to the repository that answer this question about any future
  window, in place of a prose figure nobody can reproduce.
- `scripts/lib/test-selection.mjs` is written and tested and used by the measure
  only. It is not an entry point, and nothing runs it on a change.
- The figures in the ticket that this record could not reproduce — the p25 of 36 min
  and the 57-run window — are named here as unreproduced rather than quietly
  adjusted.
