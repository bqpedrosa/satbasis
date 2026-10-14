# The agent executions are removed from CI

Two workflows ran the agents on GitHub runners: `implement-issue.yml`, an
unattended implementer, and `code-review.yml`, an unattended reviewer already
inert since [ADR-0001](0001-review-runs-attended-on-a-worker.md). Both were
dispatch-only, so neither was live on a pull request. Their remaining effect was
on the shape of the work: the unattended implementer needed a second copy of the
procedure under `.github/prompts/`, a scope guard, an artifact bundle and a
publish job, and every change to the procedure had to be mirrored into that copy
to keep the two from drifting.

The repository is developed attended, on a worker. The two workflows are
deleted, together with the scripts and prompts that existed only to serve them,
and an agent is now defined by its record and its skill. An unattended execution
is a later decision, made by pointing a new execution at the same procedure
rather than by maintaining a parallel one.

## Consequences

- `.github/workflows/implement-issue.yml`, `.github/workflows/code-review.yml`,
  `.github/scripts/check-agent-scope.mjs` and the two `implement-issue` prompts
  are removed. `AGENT_TOKEN` can be revoked; nothing reads it.
- `run-agent-loop.sh` stays, reworked as the unattended execution: it loads the
  workbook skill rather than the deleted prompts, drops the artifact bundle and
  publish job that were CI's, and is dormant until a worker calls it.
- The procedure has one home: `.agents/skills/implement-issue/SKILL.md`. The
  attended execution reads it directly.
- The deterministic CI is untouched: `ci.yml`, the per-package mutation
  workflows, the weekly `mutation.yml` and `security.yml`, and the oracle guard.
- The reviewer's eval is run by the attended review through `eval-review.sh`;
  `code-review-eval.yml` is removed with the rest, since it was the same eval
  on a runner and no pull request ran it.
- This supersedes ADR-0001's sentence that the CI workflows keep their files.
