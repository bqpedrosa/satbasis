<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

<!-- BEGIN:factory-contract -->
# Working in this repository

This repository is delivered through the **dark factory** — [bqpedrosa/dark-factory](https://github.com/bqpedrosa/dark-factory) — which owns the pipeline, the stages, the review that certifies a pull request, the git work and the run's state. Its [README](https://github.com/bqpedrosa/dark-factory/blob/main/README.md) is the contract a driver composes, and its [decision records](https://github.com/bqpedrosa/dark-factory/blob/main/docs/adr/README.md) say why it has that shape.
A person asking you to fix, deliver or drive an issue is asking for a run of that
pipeline. The change arrives through the run: you do not commit it and push it
yourself. Where a run cannot be started, the request is not concluded by hand
either — it goes back to the person who asked.

What this repository owns is what the work is judged against: its own standard, its own decision records, its own oracles, and the facts the engine is told about it.

<!-- BEGIN:factory-pointers -->
- **Standard.** [`CONTRIBUTING.md`](CONTRIBUTING.md) — the rules this repository's code is held to, and what decides each of them.
- **Decisions.** [`docs/design/adr/README.md`](docs/design/adr/README.md) — one line per decision; read the index, then open the one or two that govern the change.
- **Tests.** [`docs/agents/test-strategy.md`](docs/agents/test-strategy.md) — which oracle decides what.
- **Labels.** [`docs/agents/triage-labels.md`](docs/agents/triage-labels.md) — this repository's issue labels, mapped onto the roles the stages speak in.
<!-- END:factory-pointers -->

Nothing here restates the factory. A sentence in this file, or in the standard, that would become false when the factory releases is a review finding, not a description to keep in sync.

A section whose own heading carries `held by: pnpm test` is a section a check decides, so it is not handed to a stage at all: stating the marker is how a project spends no line on that rule, and the marker is stripped either way. Naming nothing (`held by: —`) is a rule nothing decides but a person reading it, and that section is handed as if it carried no marker. The marker is a way for a project to say what holds a rule, not a spelling its standard owes: a standard that names each rule's oracle another way — beside the rule, with its sections still handed — is one this contract says nothing about.

## An ordinary request for new work is a request for decomposition

A person asking for a new feature, behavior or multi-part change with no issue yet is asking for the factory's decomposition conversation: applicable specialist references are consulted and their decisions recorded before a spec, tickets or readiness. An explicit instruction not to use decomposition is honored.

## A driver decides nothing a person owns

A driver composes a run and brings its decisions to a person; it does not make one. That includes the findings a review decided: the engine asks a person where each one went, and refuses a home that is not there ([dark-factory ADR-0070](https://github.com/bqpedrosa/dark-factory/blob/main/docs/adr/0070-a-decided-judgement-finding-is-disposed-of-before-the-run-ends.md)). Which findings count, and what a home is, is this repository's, and the standard states it.

## A sitting pays for every turn it takes

Every turn resends the whole context, and a turn adds more than its reads: its reasoning block is resent with every later turn, so one batched turn writes one block where three turns write three. Batch independent calls and searches into one turn, and sequence them only when a later result needs an earlier one.

Land a decision before a compaction passes it. A decision the context no longer holds is not one, so it is written to the record that owns it — a decision record, an issue's own body — rather than left to survive a summary.

## Where a fix goes

A defect in the factory is fixed in [bqpedrosa/dark-factory](https://github.com/bqpedrosa/dark-factory), not worked around here. When a lesson, a review or a run names behaviour the engine owns — how it commits, pushes, routes or prompts — the remedy lands in that repository, and this one keeps only the operational lesson.

A gap a change finds is fixed in that change. A decision it takes is recorded with it, in the log that owns it, only when it decides a public contract or API, a schema or backup-format version or migration path, a security or privacy posture, a deployment topology, a workflow or process rule, or a choice between reasonable alternatives a later reader would question. Routine implementation choices — behaviour details, warnings, hook triggers, local UI states — live in the commit message and diff and need no record, and review does not flag their absence by default. The implementer decides first, writing a short record when a named category applies or doubt is material; review files a hard finding only when the diff plainly decides a named category, not merely because another implementation was possible, and does not ask a person whether the standard applies (ADR-0086). A person may still direct a record at a gate. Each log's index states how a decision is superseded, and a decision already taken is not deferred work.

A record states the decision, why it was taken, and its consequences with the evidence that shows them; it links the ticket or specification instead of restating its context, and stays short by default. A project's own standard may add requirements to that shape.

A correction that changes no decision the record takes is made in place, with a `Corrected:` line naming the issue and the commit; a change to what a record decides is a new record naming the one it supersedes in a `Supersedes:` header line. A decision index is one row per record — its linked title, plus any record its header supersedes or amends.

A gap the change defers is a record rather than prose: an issue carrying its acceptance criteria, its out-of-scope section and the readiness marker this repository's labels name, without which it is a gap nothing picks up; the week the beat that week is owed opens that issue for; or the delivery that already landed the work, named so a reader can check it. Deferring the work is a decision; losing the gap is not.

A change that writes a decision record is approved by a person on the diff rather than on a description of it, at the approval paths this repository's own configuration names.
<!-- END:factory-contract -->

## This repository's own facts

[ADR-0008](docs/agents/adr/0008-the-machinery-moved-to-the-factory.md) is the split between the machinery, which is the factory's, and what this repository owns. [`docs/agents/README.md`](docs/agents/README.md) states the test that decides which side of it a fact falls on, and anything that differs between projects is a path in one of the pointers above rather than prose.

[`CONTRIBUTING.md`](CONTRIBUTING.md) §3.3 says when a change is ready to merge, and which three records dispose of a finding.

A decision is recorded in the log that owns it: [`docs/design/adr/`](docs/design/adr/) for a decision about the product, [`docs/agents/adr/`](docs/agents/adr/) for one about how work is produced and judged.

The paths a decision-record change needs a maintainer's approval at are `factory.toml`'s `protectedPaths` and `.github/CODEOWNERS`.

The pointers above are this repository's, in `factory.toml`'s `[agents]` table, which the block is rendered from: a pointer is changed there and not here.
