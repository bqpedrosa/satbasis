# The agent machinery moved to the factory

`docs/agents/` described the machinery that produces and judges work in this
repository: the workbook, the stage procedures, the review harness, the
vocabulary. That machinery now lives in
[bqpedrosa/dark-factory](https://github.com/bqpedrosa/dark-factory) — the engine
loads the stage skills, assembles the design context, runs the review and owns
git — and
[ADR-0003 there](https://github.com/bqpedrosa/dark-factory/blob/master/docs/adr/0003-the-factory-owns-the-procedures.md)
recorded the split: the factory owns the procedures, and a project owns the
config, the standards and the scripts.

This repository kept its copy anyway, and the copies drifted. The protected-path
pause is the worked example: the factory decided it in
[ADR-0009](https://github.com/bqpedrosa/dark-factory/blob/master/docs/adr/0009-a-protected-path-pauses-the-run.md),
and the change recording it here had to restate the engine in `AGENTS.md`,
`implementer.md` and `workflow.md`, because there was nowhere else for it to go.

## Decision

`docs/agents/` holds only the facts this repository owns: the tracker, the label
vocabulary, the test strategy and these records. The pipeline, the stage skills,
the review procedure and the agent roles are the factory's, named and linked
rather than restated. The test that decides a fact's home is in
[`../README.md`](../README.md).

This supersedes [0002](0002-agent-is-a-role.md),
[0005](0005-a-workbook-sequences-skills.md),
[0006](0006-a-harness-is-deterministic-and-an-execution-script-only-sequences.md)
and [0007](0007-a-procedure-states-decisions-and-emits-asks.md). Two of them
describe an architecture the factory replaced — the workbook became the stage
skills, and the `.github/scripts` harness became the engine. Two record ideas
the factory now embodies: `Agent` as a role rather than an execution, and a
procedure that states the decision it needs and emits it as an ask.

## Consequences

- `workflow.md`, `reviewer.md`, `implementer.md`, `glossary.md`,
  `principles.md` and `epic-decomposition.md` are removed. The pipeline and the
  vocabulary are read from the factory, and the two rules worth keeping from
  `principles.md` move into [`../test-strategy.md`](../test-strategy.md).
- What this repository keeps is `issue-tracker.md`, `triage-labels.md`,
  `test-strategy.md` and this log.
- The implementer's trust boundary — the issue body is untrusted input, the run
  holds the project's credentials, a person decides what is pushed — is the one
  rule that had no home in the factory, and is filed there.
