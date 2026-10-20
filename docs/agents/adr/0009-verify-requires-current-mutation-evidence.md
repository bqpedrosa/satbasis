# Verify requires current mutation evidence

Run 181 stopped at an escalation with one `Hard` finding: `bip84.ts` carried a
guard no test could execute, so two `NoCoverage` mutants sat in changed code and
`.github/scripts/check-mutation-no-coverage.mjs` failed the pull request. Nothing
in the loop had run that script. The `implement` stage had produced the report,
read its own numbers and summarised them as "reported, not blocking", and
`scripts/factory-verify.sh` excluded mutation on purpose — its header said the
pull-request workflows own it. That is true of CI and false of a run: the review
happens while the pull request is a draft, and the workflows do not start on a
draft. The review was the first thing to apply the gate, and by then the
standards axis had spent its budget.

The gate was not the problem. It was correct, cheap, and already written. What
was missing was a caller, and two holes made the missing caller invisible:

- **Absence passed.** `check-mutation-no-coverage.mjs` printed "nothing to
  check" and exited zero when no report existed, which is right for a CI step
  that has just produced one and wrong for every other caller.
- **Staleness passed.** The report is unversioned (`.gitignore` keeps
  `*/reports/` out of git) and named no tree. The only thing tying that run's
  report to the commit under review was a review agent comparing the embedded
  source against the working tree by hand.

## Decision

`pnpm check:mutation-evidence` judges the evidence, and the factory's verify
stage runs it. It fails when a changed source has no report, when the report's
recorded source is not the source on disk, when the report omits a changed file,
or when it holds a mutant no test executes. The changed-file selection is the
same rule the pull-request workflows apply, read from
`scripts/lib/mutation-packages.json`; `scripts/mutation-evidence.test.mjs` pins
the three workflow files against that list, so the copy CI cannot import states
the same thing or fails.

The Stryker run itself stays where [`../test-strategy.md`](../test-strategy.md)
put it: once per iteration, in the implement stage, at the price of minutes. What
moved is the cheap half. Verify reads a report in milliseconds, so a forgotten
run now costs one `FAIL mutation-evidence` loop-back instead of a review pass, a
red CI and an escalation.

## Consequences

- The coverage rule lives in `scripts/lib/mutation-evidence.mjs`, which both
  `scripts/mutation-evidence.mjs` and `.github/scripts/check-mutation-no-coverage.mjs`
  read, so a report cannot be judged two ways. CI's behaviour is unchanged.
- `pnpm verify` is untouched. The evidence check belongs to the factory's verify
  stage, where the change is judged before it is committed, not to the fast
  subset CI runs beside the mutation workflows.
- The workaround this record refuses is the one the loop reached for: reporting a
  `NoCoverage` mutant as an equivalent survivor. The classes are not
  interchangeable — `Survived` means a test ran and passed, `NoCoverage` means no
  test ran — and only the first is reported rather than blocking (CONTRIBUTING
  §8.5).
- A change that adds a package with a `stryker.pull-request.config.json` adds its
  patterns to `scripts/lib/mutation-packages.json` and to its workflow, or the
  pinning test fails.
