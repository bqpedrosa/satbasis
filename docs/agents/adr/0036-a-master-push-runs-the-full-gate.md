# ADR-0036: A master push runs the full gate

- Status: Accepted
- Date: 2026-12-30
- Supersedes: [ADR-0064](../../design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md)
  §Decision 1's push clause "A push to master runs one guard job, and nothing
  else" and its clause "The `Checks` and `Integration tests` jobs stay exactly
  as they are, gated to `pull_request`" for push gating only. Removing `guard`
  also overtakes [ADR-0029](0029-docs-only-changes-run-lint-alone.md)'s "The
  push-to-master guard is untouched: setup action and build" and "the guard job
  keeps its unconditional setup and build", and
  [ADR-0035](0035-pull-request-integration-runs-beside-checks.md)'s "`guard`,
  `checks` and `image` are unchanged", only where they name the `guard` job.
  ADR-0003's push-trigger sentence was already superseded by ADR-0064 and
  remains superseded. No accepted record is edited.
- Reads: `.github/workflows/ci.yml`, `.github/actions/setup/action.yml`,
  `.githooks/pre-push`, [ADR-0003](0003-consolidated-pull-request-checks.md),
  [ADR-0064](../../design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md),
  [ADR-0035](0035-pull-request-integration-runs-beside-checks.md),
  `CONTRIBUTING.md` §3.3

## Context

[ADR-0003](0003-consolidated-pull-request-checks.md) kept CI off a push to
`master` under the private repository's 2,000-minute Actions allowance (~1,980
minutes in 30 days), and
[ADR-0064](../../design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md)
restored a guard-only push, resting on the delivery run's own `pnpm verify` and
the local `.githooks/pre-push` backstop. The repository is now public
(`gh repo view bqpedrosa/satbasis --json visibility` prints `PUBLIC`), so
standard GitHub-hosted Actions minutes are free, and the hook is client-side
and unset (`git config core.hooksPath` in the coordinator checkout). The direct
landing [a699f95](https://github.com/bqpedrosa/satbasis/commit/a699f95) ran
only `Guard` (32 s, setup and build) after only `pnpm lint` in the worker, so
unit and Playwright evidence went unrun on `master`.

## Decision

A push to `master` in `.github/workflows/ci.yml` runs the full gate: `checks`
(full `pnpm verify`, including build), `integration` (Playwright) and `image`
smoke, starting together per
[ADR-0035](0035-pull-request-integration-runs-beside-checks.md). The `guard`
job is removed because `checks` runs the same checkout, frozen-lockfile install
and `pnpm build` inside `pnpm verify`. `Classify changed paths` stays
pull-request only, so a push's empty `lint_only` output runs the full steps in
all three jobs. Pull-request behaviour is unchanged: a draft skips the jobs, a
lint-only change runs lint alone, and `cancel-in-progress` stays pull-request
only so a push verdict is never cancelled.

## Considered alternatives

- **Keep the guard-only push.** Rejected: the premise fails for direct
  landings, and the private-repository Actions budget reason is gone.
- **Keep the guard beside the full gate.** Rejected: setup and build run twice
  on every landing.
- **Put only `pnpm verify` in the guard.** Rejected: it drops Playwright.
- **Rely on installing `.githooks/pre-push`.** Rejected: it is client-side,
  bypassable, and not evidence a server can read; this checkout has it unset.

## Consequences

- A master push's wall clock becomes the longer of `Checks` (~5 min) and
  `Integration tests` (~7–9 min) per
  [ADR-0035](0035-pull-request-integration-runs-beside-checks.md), instead of
  the guard's 32–78 s, on free standard-runner minutes.
- The push run on the landing commit shows `Checks`, `Integration tests` and
  `Image smoke`, with no `Guard`.
- `CONTRIBUTING.md` §3.3's sentence now names the master-push run.
- Reversal: if public runner limits, queueing or wall clock make every master
  push too heavy, restore a guard-only push under a superseding record.
