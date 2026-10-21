<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

# Working in this repository

`CONTRIBUTING.md` is the coding standard, and every rule it states names the oracle that decides it. The machinery that produces and judges work — the pipeline, the stage procedures, the review and the agent roles — is the factory's: [bqpedrosa/dark-factory](https://github.com/bqpedrosa/dark-factory). This repository supplies its configuration, standards and oracles; [docs/agents/README.md](docs/agents/README.md) says what stays here.

Start with the design context: the factory assembles it in its `gather-context` stage, ranked against the paths the change names. The decision records and specification documents it prints are standards sources alongside `CONTRIBUTING.md`, and the review is judged against the same context. Outside a factory run, [`docs/design/adr/README.md`](docs/design/adr/README.md) is the same index: read it, then open the one or two records that govern the change.

A run is driven with `factory run <id> --json` in a loop until `nextAction` is `none` — a draft pull request the run's own `review` stage certified. A `gate` and a `stop-human` wait on a person: approve or send back, and answer. A `stop-mechanical` is an escalation, not a question. `factory review <pr>` is not part of the loop. A driver stops at `nextAction` `none`: it reports the verdict, the judgement findings and the issues it filed, and changes nothing on the branch. Fixing a judgement finding is a person's instruction, not a driver's initiative.

The tests a change must satisfy, and the oracle responsible for each, are in [docs/agents/test-strategy.md](docs/agents/test-strategy.md). What certifies a pull request, and when a change is ready to leave draft, is `CONTRIBUTING.md` §3.3.

The files that judge a change are listed in `.github/CODEOWNERS` — tests, `.github/**`, `packages/core/stryker.config.json`, `scripts/check-boundaries.mjs`, `biome.json`, `docs/design/adr/**`, `CONTRIBUTING.md` and `.agents/skills/**`. Changing them needs a maintainer's approval.

## Where a fix goes

A defect in the dark factory is fixed in [bqpedrosa/dark-factory](https://github.com/bqpedrosa/dark-factory), not worked around here. When a lesson, a review or a run names behaviour the engine owns — how it commits, pushes, routes or prompts — the remedy lands in that repository, and this one keeps only the operational lesson.

A gap a change finds is fixed in that change, and the decision the fix took is recorded in `docs/design/adr/` alongside it. The ADR travels with the change; a decision already taken is not deferred work.

A gap the change defers is a GitHub issue carrying the acceptance criteria, the out-of-scope section and the readiness marker [docs/agents/triage-labels.md](docs/agents/triage-labels.md) names — an issue without one is a gap nothing picks up. Deferring the work is a decision; losing the gap is not.

`docs/design/adr/` is in `factory.toml`'s `protectedPaths`, so a change that writes one is approved by a maintainer on the diff rather than on a description of it ([dark-factory ADR-0009](https://github.com/bqpedrosa/dark-factory/blob/master/docs/adr/0009-a-protected-path-pauses-the-run.md)). A deferral touches no file and blocks nothing, so it is a named non-goal the review reports. A change that contradicts an accepted ADR awaits the decision itself: the log is append-only, so it supersedes in a new ADR naming the one it replaces.
