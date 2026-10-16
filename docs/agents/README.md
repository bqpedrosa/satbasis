# docs/agents

What this repository still owns about how work is produced and judged, and the
rule that decides what may be written here.

## What lives here

| File | Is |
| --- | --- |
| [`issue-tracker.md`](issue-tracker.md) | where this repository's issues live, and how a change is fetched |
| [`triage-labels.md`](triage-labels.md) | this repository's label strings for the five canonical triage roles |
| [`test-strategy.md`](test-strategy.md) | which oracle decides what, and how tests are written here |
| [`adr/`](adr/) | this repository's decisions about how work is produced and judged |

`issue-tracker.md` and `triage-labels.md` are read by the vendored engineering
skills (`mattpocock/skills`, recorded in `skills-lock.json`), so their paths are
that convention's, not ours. A procedure authored in this repository — such as
`.agents/skills/decompose-epic/` — is a skill, and lives with its skill.

## What does not live here

The pipeline, its stages and stage skills, the review procedure and the agent
roles are the factory's: [bqpedrosa/dark-factory](https://github.com/bqpedrosa/dark-factory).
This repository supplies the configuration (`factory.toml`), the standards
(`CONTRIBUTING.md`, `docs/design/`) and the oracles (`scripts/`).

## The rule

One fact, one home. The test that decides the home:

- Would this sentence become false when dark-factory releases, and nothing here
  changes? Then it describes the engine: its home is that repository, linked from
  here rather than stated here.
- Would it become false when this repository's `factory.toml`, `CONTRIBUTING.md`
  or `docs/design/` changes? Then it is this repository's fact, and it belongs
  here.

Restating the engine is a review finding, not a description to keep in sync.

- **Never edit a vendored skill.** `.agents/skills/*` is synced from
  `mattpocock/skills` (`skills-lock.json` records each hash). Edit a skill
  authored in this repository, or remove a vendored one and write its
  replacement.
