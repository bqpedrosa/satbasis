# ADR-0029: Docs-only changes run lint alone

- Status: Accepted
- Date: 2026-12-10
- Issues: #564
- Reads: `scripts/docs-only-change.mjs`, `scripts/factory-verify.sh`,
  `.github/workflows/ci.yml`, [ADR-0064](../../design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md)

## Context

PR #563 changed two files — a new ADR and its index row, both markdown — yet
CI's Checks job ran `pnpm verify` plus the Playwright setup and integration
suite, and a factory run delivering the same diff paid
`scripts/factory-verify.sh`'s unconditional sequence: lint, typecheck, build,
unit tests, Playwright integration, changed-lines coverage. Nothing in such a
diff can be broken by a type error, a failed build, or a failing scenario; the
run time buys no assurance.

## Decision

- **One definition, in a tested module.** `scripts/docs-only-change.mjs`
  exports `isDocsOnlyChange`: a changed-path list is docs-only when it is
  non-empty and every path ends `.md`. Its CLI — paths as arguments, or as a
  newline-separated listing on stdin — prints nothing and exits 0 for
  docs-only, 1 otherwise. `scripts/docs-only-change.test.mjs`, run by
  `pnpm test:scripts`, pins the cases: markdown-only true; any source, JSON,
  lockfile, workflow or script path false; empty and undeterminable lists
  false.
- **The rule is fail-safe toward running gates.** A changed set that cannot
  be determined — no base ref, a failed diff, an empty listing — is not
  docs-only in both consumers: the shell verify keeps its full sequence and
  the workflow runs the steps it would otherwise skip. No failure mode of the
  classification spends less verification, only more.
- **`scripts/factory-verify.sh` scopes by changed paths.** The changed set is
  the committed diff against the merge-base with `origin/master`
  (`base..HEAD`) unioned with the uncommitted `git diff --name-only HEAD`;
  any failure in that determination is not docs-only. On a docs-only delivery
  the script runs `check lint pnpm lint`, prints no line for the gates that
  did not run — the coverage gate's existing precedent in the same file — and
  exits with lint's verdict. On any other delivery the gate sequence and its
  PASS/FAIL lines are unchanged.
- **CI scopes the same way, in both pull-request jobs.** The Checks and
  Integration jobs check out with `fetch-depth: 0` and classify over the pull
  request's base..head diff through the same module. On a docs-only pull
  request the Checks job runs `pnpm lint` alone (its `Verify` and `Build`
  steps are skipped) and the Integration job skips its Playwright cache,
  browser setup and run steps. On any other pull request — and whenever the
  event is not a pull request or classification fails — every step runs as
  before. The push-to-master guard is untouched: setup action and build, as
  [ADR-0064](../../design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md)
  requires.
- **Lint stays, always.** `pnpm lint` carries the checks a docs diff can
  fail: markdown formatting, the standards-oracle check, the boundary checks
  and the catalogue checks. Skipping lint on docs changes would skip
  precisely the gates such a diff can break, so no docs-only path in either
  consumer skips it.
- **A change to the classifier cannot classify itself docs-only.** The module
  is a `.mjs` path, and the workflow is a `.yml` path, so a pull request (or a
  factory delivery) that touches either is by the rule itself not docs-only
  and runs the full sequence.
- **Rejected: the classification written twice**, once in shell grammar and
  once in workflow expressions. Two copies of one rule drift; the module is
  the single definition both paths read.
- **Rejected: finer scoping** (per-package test selection for source
  changes). It needs its own measurement and decision; see #564's out of
  scope.

## Consequences

Evidence a checkout carries:

- `pnpm test:scripts` runs `scripts/docs-only-change.test.mjs` green:
  markdown-only true, and source, JSON, lockfile, workflow, script, empty
  and undeterminable lists false, through both the exported function and the
  CLI's exit code.
- `bash scripts/factory-verify.sh <id>` in a tree whose only change against
  `origin/master` is markdown prints the lint result alone — one `PASS lint`
  or its `FAIL lint` lines — and exits with lint's verdict; the same script
  on any other change runs lint, typecheck, build, unit, integration and,
  when unit passed, coverage-changed, with their existing lines.
- `.github/workflows/ci.yml` parses as YAML; its Checks job classifies before
  `Verify` and conditions `Verify`/`Build` on `docs_only != 'true'` and the
  lint-only step on `== 'true'`, and its Integration job conditions the
  Playwright cache, setup and run steps the same way, while the guard job
  keeps its unconditional setup and build.

What this change cannot see:

- **Untracked files in a factory worktree.** The changed set is the committed
  diff unioned with the tracked uncommitted diff against HEAD; an untracked
  file is in neither. An untracked markdown file makes the set no larger, and
  an untracked source file beside a committed markdown change is invisible to
  the classification — the delivery machinery commits a run's work before
  verify reads it, so the invisible shape is a person's uncommitted scratch,
  not a delivery. A reader who wants it seen stages or commits the file.
- **Paths git quotes.** A path needing quoting (non-ASCII bytes, a newline)
  reaches the classifier quoted and does not end `.md`, so it reads as not
  docs-only and the full sequence runs — the fail-safe direction, at the cost
  of the saving, never of a gate.
- **The workflow wiring itself.** No check in this tree parses a workflow;
  the first docs-only pull request after this lands is what reads the new
  conditions on a runner, and the fallback if it reds is the unconditional
  steps, recorded by a later record.

Reversal: if a docs-only change is ever shown to break a gate this record
skips — a markdown change that reds typecheck, build, unit or integration —
the classification comes out of both consumers, or narrows to the paths that
cannot, and this record is superseded.
