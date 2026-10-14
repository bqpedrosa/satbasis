<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

# Working in this repository

`CONTRIBUTING.md` is authoritative for coding standards. `docs/agents/` holds the workflow: `README.md` maps the agents and where each of their parts lives, `test-strategy.md` for which oracle is responsible for what, `code-review.md` for the CI review, `issue-tracker.md` for the spec source.

## Start with the design context

`node .github/scripts/select-design-context.mjs .` prints the architecture decision records and the specification documents for the area, most relevant first. Pipe the paths you expect to touch into it on stdin to rank them. It is the same context the CI review is judged against, so a decision or a specification line means the same thing in both places. Treat both kinds of document as standards sources alongside `CONTRIBUTING.md`.

## Tests

`CONTRIBUTING.md` §8.5 governs: one criterion per field for any data structure the change touches, traceable to a document, and a floor rather than a ceiling. The criteria belong in the pull request description under `Acceptance criteria` — that, not the issue, is what the review's Spec axis reads.

Before opening a pull request: `pnpm verify`, `pnpm check:commits` and `pnpm check:pr`, and for core changes `pnpm --filter @zk-sats/core exec stryker run stryker.pull-request.config.json --mutate "<changed files>"`. A surviving mutant is behaviour nothing asserts. Run `pnpm verify` against the commit: the review reads `merge-base...HEAD`, so an uncommitted change is invisible to it. Install the pre-push hook once per clone with `pnpm hooks:install`.

## Reviewing

Run the `review-pr` procedure before marking a pull request ready for review, and record its verdict on the pull request — `CONTRIBUTING.md` §3.3. The same harness has a CI execution, inert since [ADR 0001](docs/agents/adr/0001-review-runs-attended-on-a-worker.md): restoring its trigger restores the pipeline.

The files that judge a change are listed in `.github/CODEOWNERS` — tests, `.github/**`, `packages/core/stryker.config.json`, `scripts/check-boundaries.mjs`, `biome.json`, `docs/design/adr/**`, `CONTRIBUTING.md` and `.agents/skills/**`. Changing them needs a maintainer's approval.
