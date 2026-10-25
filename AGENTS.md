<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

# Working in this repository

This repository is delivered through the **dark factory** — [bqpedrosa/dark-factory](https://github.com/bqpedrosa/dark-factory) — which owns the pipeline, the stages, the review that certifies a pull request, the git work and the run's state. Its [README](https://github.com/bqpedrosa/dark-factory/blob/master/README.md) is the contract a driver composes, and its [decision records](https://github.com/bqpedrosa/dark-factory/blob/master/docs/adr/README.md) say why it has that shape.

What this repository owns is what the work is judged against: its standard, its decision records and its oracles. [ADR-0008](docs/agents/adr/0008-the-machinery-moved-to-the-factory.md) is that split, and [docs/agents/README.md](docs/agents/README.md) states the test that decides which side of it a fact falls on.

Nothing here restates the factory. A sentence in this file, or in `CONTRIBUTING.md`, that would become false when the factory releases is a review finding, not a description to keep in sync.

- **Standard.** [`CONTRIBUTING.md`](CONTRIBUTING.md), whose every rule names the oracle that decides it. §3.3 says when a change is ready to merge.
- **Decisions.** [`docs/design/adr/README.md`](docs/design/adr/README.md) indexes the decision records and the specification. Read it, then open the one or two that govern the change.
- **Tests.** [docs/agents/test-strategy.md](docs/agents/test-strategy.md) names which oracle decides what.
- **Labels.** [docs/agents/triage-labels.md](docs/agents/triage-labels.md) maps this repository's issue labels onto the roles the stages speak in.

## A driver decides nothing a person owns

A driver composes a run and brings its decisions to a person; it does not make one. That includes the findings a review decided: the engine asks a person where each one went, and refuses a home that is not there ([dark-factory ADR-0070](https://github.com/bqpedrosa/dark-factory/blob/master/docs/adr/0070-a-decided-judgement-finding-is-disposed-of-before-the-run-ends.md)). Which findings count, and what a home is, is this repository's, and §3.3 states it.

## Where a fix goes

A defect in the factory is fixed in [bqpedrosa/dark-factory](https://github.com/bqpedrosa/dark-factory), not worked around here. When a lesson, a review or a run names behaviour the engine owns — how it commits, pushes, routes or prompts — the remedy lands in that repository, and this one keeps only the operational lesson.

A gap a change finds is fixed in that change, and the decision the fix took is recorded with it, in the log that owns it: [`docs/design/adr/`](docs/design/adr/) for a decision about the product, [`docs/agents/adr/`](docs/agents/adr/) for one about how work is produced and judged. Each log's index states how a decision is superseded. A decision already taken is not deferred work.

A gap the change defers is a GitHub issue carrying the acceptance criteria, the out-of-scope section and the readiness marker [docs/agents/triage-labels.md](docs/agents/triage-labels.md) names — an issue without one is a gap nothing picks up. Deferring the work is a decision; losing the gap is not.

A change that writes a decision record is approved by a maintainer on the diff rather than on a description of it; `factory.toml` and `.github/CODEOWNERS` name the paths that need that approval.
