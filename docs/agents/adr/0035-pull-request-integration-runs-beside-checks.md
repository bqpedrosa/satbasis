# ADR-0035: Pull-request integration runs beside checks

- Status: Accepted
- Date: 2026-12-30
- Supersedes: [ADR-0064](../../design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md)
  §Decision 1's clause "The `Checks` and `Integration tests` jobs stay
  exactly as they are" for the `integration` job's ordering only. Nothing in
  ADR-0064 is edited.
- Reads: `.github/workflows/ci.yml`, `.github/actions/setup/action.yml`,
  `apps/web/playwright.config.ts`, `scripts/lint-only-change.mjs`,
  [ADR-0064](../../design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md)

## Context

`Integration tests` waited for `Checks` through `needs: [checks]`, so a
full-gate pull request paid their durations in series. From
`gh run view <id> --json jobs`:

| Run | End to end | `Checks` | `Image smoke` | `Integration tests` |
| --- | --- | --- | --- | --- |
| [52847071559](https://github.com/bqpedrosa/satbasis/actions/runs/52847071559) | 853 s | 302 s (`Setup workspace` 26 s, `Verify` 266 s) | 79 s | 533 s (`Setup workspace` 29 s, `Install Playwright browsers` 37 s, `Run Playwright` 449 s) |
| [52828369100](https://github.com/bqpedrosa/satbasis/actions/runs/52828369100) | 692 s | 275 s (`Verify` 242 s) | 82 s | 402 s (`Run Playwright` 341 s) |

The six full-gate successful pull-request runs in
`gh run list --workflow ci.yml --limit 80` ran 692–929 s end to end (median
811 s); the lint-only pull request `52840132983` was 107 s. `Checks` and
`Image smoke` already start together; only `Integration tests` waits.

The dependency buys no assurance. `Integration tests` has its own checkout
(`fetch-depth: 0`) and `Setup workspace` — the turbo cache key includes
`${{ github.job }}` — and runs the same `Classify changed paths` pass over the
same base..head diff. `apps/web/playwright.config.ts`'s `webServer` runs
`pnpm build && pnpm start --port ${PORT}` itself, and no step in the job reads
an artifact from `Checks`: it uploads its own on failure. The browser cache
keys on `pnpm-lock.yaml`.

## Decision

On pull requests, `.github/workflows/ci.yml`'s `integration` job runs beside
`checks` and `image` — `needs: [checks]` is removed. Everything else in the
job is unchanged: its pull-request-not-draft `if`, checkout, setup,
classification and `lint_only` conditions, Playwright browser cache/install,
`Run Playwright`, and artifact upload. `guard`, `checks` and `image` are
unchanged.

## Considered alternatives

- **Keep `needs: [checks]` for fail-fast.** It saves Playwright runner minutes
  on a failed pull request, but costs 4–6 min of wall clock on every full-gate
  pull request. ADR-0064's window had 7 failures in 103 CI runs, all
  `dependabot/**`, failing in about 30 s, and the pull-request concurrency
  group cancels superseded runs. Rejected: the serial wait is paid on every
  full pull request, while the failure case is fast and often superseded.
- **Shard Playwright.** A separate, later measurement, not in this change.

## Consequences

- The pull request's end-to-end wall clock becomes the longer of `Checks` and
  `Integration tests` rather than their sum, at the cost of Playwright minutes
  on a pull request whose `Checks` fail; superseded runs are cancelled by the
  pull-request concurrency group.
- The after-measurement is the first ~10 full-gate pull-request runs after
  landing, expecting end-to-end wall clock to fall from ~11.5–15.5 min to
  roughly the longer job (~7–9 min). A fresh checkout reads it with
  `gh run list --workflow ci.yml --limit 80 --json databaseId,event,createdAt,updatedAt`
  and `gh run view <id> --json jobs`.
- Reversal: if those ~10 runs do not show the saving, or `Integration tests`
  becomes unreliable, restore `needs: [checks]` under a superseding record.
