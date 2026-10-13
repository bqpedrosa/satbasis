# Implement issue

`.github/workflows/implement-issue.yml` implements one issue when it is dispatched with that issue's number, reviews its own change with the same harness CI uses, and opens a pull request. The workflow and the scripts under `.github/scripts/` are the source of truth for how it runs; this file records only the setup it needs, the trust boundary it draws, and the dispatch that starts it.

## Setup

Add an `AGENT_TOKEN` repository secret holding a fine-grained personal access token scoped to this repository with `contents: write` and `pull_requests: write`.

Before the agent starts, the workflow probes the token with a dry-run push, so a token that cannot write fails the run in seconds rather than after the agent has spent its budget.

The publish job opens the pull request with `AGENT_TOKEN` rather than the automatic `GITHUB_TOKEN`, because a pull request opened with `GITHUB_TOKEN` triggers no workflows: CI, the conventions checks, the oracle guard and the AI review would never run on it.

## The handoff between the jobs

The implement job holds no write credential and runs on a runner that is thrown away, so it uploads everything its run produced as one `agent-issue-<issue>` artifact: the transcripts, the review reports under `review/`, the pull request body and commit message the agent wrote, and the commit itself as `agent.bundle`, carrying the branch `agent/issue-<issue>`. The publish job downloads that artifact onto a fresh runner, fetches the branch out of the bundle, pushes it, and opens or updates the pull request from the same metadata.

A publish that fails therefore costs a re-run of the publish job rather than another agent run, and the agent's work is recoverable from the artifact by hand:
```bash
gh run rerun --failed <run-id>
```

```bash
gh run download <run-id> -n agent-issue-<issue> -D /tmp/agent
git fetch /tmp/agent/agent.bundle refs/heads/agent/issue-<issue>:refs/heads/agent/issue-<issue>
git push origin agent/issue-<issue>
```

A run whose loop stops early is red and opens no pull request, but it still uploads the bundle: `run-agent-loop.sh` commits what the agent had written before it stopped and bundles that.

## Trust boundary

Dispatching the workflow is the authorization. Only a maintainer can dispatch it, and the issue body is untrusted input to the agent. The `agent:ready` label is a readiness marker: it starts nothing, because GitHub fires `issues: labeled` for labels applied at issue creation, so a label trigger would run for every issue created ready.

Start one issue at a time, and only once its blockers are closed. The workflow refuses to start an issue that still has an open blocker.

The agent step runs `pi --print` with tools against `.github/prompts/implement-issue.md`, or `.github/prompts/implement-issue-fix.md` after a failed review. Its environment holds `DEEPSEEK_API_KEY` and configuration only. `AGENT_TOKEN` is read by the credential probe, which passes it to git as an inline header rather than writing it into `.git/config`, and by the publish job, which runs on a runner the agent never touches.

`.github/scripts/check-agent-scope.mjs` fails the run when the agent changes a protected path: anything under `.github/`, `scripts/` or `.agents/`, `AGENTS.md`, `CONTRIBUTING.md`, `biome.json`, any `stryker*.config.json` or `vitest*.config.*`, or anything under `docs/design/adr/`. A finding whose only fix is in one of those paths stops the agent instead: it records the path and the required change in `blocked.txt`, the run goes red, and a maintainer lands the standard or ADR change before dispatching again.

## Starting a run

```bash
gh workflow run implement-issue.yml -f issue=<n>
```
