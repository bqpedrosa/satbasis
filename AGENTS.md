<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

# Working in this repository

`CONTRIBUTING.md` is the coding standard, and every rule it states names the oracle that decides it. The agent workflow lives in [docs/agents/README.md](docs/agents/README.md): which agent runs which procedure, where each part lives, and how each execution is dispatched. The vocabulary is in [docs/agents/glossary.md](docs/agents/glossary.md).

Start with the design context: the factory assembles it in its `gather-context` stage, ranked against the paths the change names. The decision records and specification documents it prints are standards sources alongside `CONTRIBUTING.md`, and the review is judged against the same context.

The tests a change must satisfy, and the oracle responsible for each, are in [docs/agents/test-strategy.md](docs/agents/test-strategy.md). Run the review with `factory review <pr>` before marking a pull request ready for review, and record its verdict on the pull request — [docs/agents/reviewer.md](docs/agents/reviewer.md) and `CONTRIBUTING.md` §3.3.

The files that judge a change are listed in `.github/CODEOWNERS` — tests, `.github/**`, `packages/core/stryker.config.json`, `scripts/check-boundaries.mjs`, `biome.json`, `docs/design/adr/**`, `CONTRIBUTING.md` and `.agents/skills/**`. Changing them needs a maintainer's approval.

## Where a fix goes

A defect in the dark factory is fixed in [bqpedrosa/dark-factory](https://github.com/bqpedrosa/dark-factory), not worked around here. When a lesson, a review or a run names behaviour the engine owns — how it commits, pushes, routes or prompts — the remedy lands in that repository, and this one keeps only the operational lesson.

A gap a change finds is fixed in that change, and the decision the fix took is recorded in `docs/design/adr/` alongside it. The ADR travels with the change; a decision already taken is not deferred work.

A gap the change defers is a GitHub issue carrying the acceptance criteria, the out-of-scope section and the readiness marker [docs/agents/triage-labels.md](docs/agents/triage-labels.md) names — an issue without one is a gap nothing picks up. Deferring the work is a decision; losing the gap is not.

`protectedPaths` in `factory.toml` is checked against the change's own diff: a change that must write an ADR under `docs/design/adr/` ends as a blocker naming the path, and a person writes it. A deferral touches no file, so nothing blocks it — it is a named non-goal the review reports, and letting a run carry the ADR to the pull request instead is a change in [bqpedrosa/dark-factory](https://github.com/bqpedrosa/dark-factory). A change that contradicts an accepted ADR awaits the decision itself: the log is append-only, so it supersedes in a new ADR naming the one it replaces.
