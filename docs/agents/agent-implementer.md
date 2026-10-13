# Agent implementer

`.github/workflows/agent-implement.yml` implements one issue when it is dispatched with that issue's number, reviews its own change with the same harness CI uses, and opens a pull request. The workflow and the scripts under `.github/scripts/` are the source of truth for how it runs; this file records only the setup it needs, the trust boundary it draws, and the dispatch that starts it.

## Setup

Add an `AGENT_TOKEN` repository secret holding a fine-grained personal access token scoped to this repository with `contents: write` and `pull_requests: write`.

The workflow opens the pull request with `AGENT_TOKEN` rather than the automatic `GITHUB_TOKEN`, because a pull request opened with `GITHUB_TOKEN` triggers no workflows: CI, the conventions checks, the oracle guard and the AI review would never run on it.

## Trust boundary

Dispatching the workflow is the authorization. Only a maintainer can dispatch it, and the issue body is untrusted input to the agent. The `agent:ready` label is a readiness marker: it starts nothing, because GitHub fires `issues: labeled` for labels applied at issue creation, so a label trigger would run for every issue created ready.

Start one issue at a time, and only once its blockers are closed. The workflow refuses to start an issue that still has an open blocker.

The agent step runs `pi --print` with tools against `.github/prompts/implement.md`, or `.github/prompts/fix.md` after a failed review. Its environment holds `DEEPSEEK_API_KEY` and configuration only; `AGENT_TOKEN` is confined to the step that pushes and opens the pull request, so the agent cannot read it.

`.github/scripts/check-agent-scope.mjs` fails the run when the agent changes a protected path: anything under `.github/`, `scripts/` or `.agents/`, `AGENTS.md`, `CONTRIBUTING.md`, `biome.json`, any `stryker*.config.json` or `vitest*.config.*`, or anything under `docs/design/adr/`.

## Starting a run

```bash
gh workflow run agent-implement.yml -f issue=<n>
```
