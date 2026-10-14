# Pull-request checks are consolidated, and the heavy passes run weekly

The four `ci.yml` jobs each paid for checkout, Node, a Turbo cache restore and `pnpm install` so that a sub-minute task could run once, and the workflow ran on every pull request and again on the push to master. A daily mutation cron and a security workflow re-checked the same things per pull request, and the oracle guard was a no-op for an owner-authored change. The 30 days to 14 October came to about 1,980 Actions minutes against a free allowance of 2,000, so the account stopped running jobs entirely. The four jobs are now one, pull requests are the only trigger, `mutation.yml` and `security.yml` run weekly on the default branch, and the guard and conventions workflows are deleted — their checks are `pnpm check:commits` and `pnpm check:pr`, which run in seconds locally.

This changes a consequence of [ADR-0001](0001-review-runs-attended-on-a-worker.md), which recorded the mechanical CI as untouched and out of scope. It is the same trade that decision made for the review, applied to the rest: a check whose per-change equivalent runs locally in seconds does not need a runner.

## Consequences

- The local gate is `pnpm verify`, run against the commit, with `.githooks/pre-push` as the backstop. A green pull request now means one consolidated job and the integration tests passed, not that everything was checked there.
- `mutation-pr` still runs on pull requests that touch `packages/core`, because per-change mutation is the one signal whose local equivalent is slow.
- The weekly passes are the only thing covering the default branch, and `ci.yml` no longer runs on a push to master, so a broken merge is found by the next pull request rather than immediately.
