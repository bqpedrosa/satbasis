# docs/agents

What this repository still owns about how work is produced and judged, and the
rule that decides what may be written here.

## What lives here

| File | Is |
| --- | --- |
| [`issue-tracker.md`](issue-tracker.md) | where this repository's issues live, and how a change is fetched |
| [`triage-labels.md`](triage-labels.md) | this repository's label strings for the five canonical triage roles |
| [`decompose-epic.md`](decompose-epic.md) | this repository's sizing and irreversible-move guardrails for epic decomposition |
| [`test-strategy.md`](test-strategy.md) | which oracle decides what, and how tests are written here |
| [`adr/`](adr/) | this repository's decisions about how work is produced and judged |

`issue-tracker.md` and `triage-labels.md` are read by the factory's
decomposition procedures (`factory decompose`, ADR-0307 in
[bqpedrosa/dark-factory](https://github.com/bqpedrosa/dark-factory)), so
their paths are that convention's, not ours. The decomposition procedures
themselves are the factory's, not skills vendored here; this repository
keeps the guardrails record ([`decompose-epic.md`](decompose-epic.md))
plus those tracker and label facts. This repository vendors no skills now:
the decomposition procedures are the factory's (`factory decompose`,
ADR-0307/0308 in
[bqpedrosa/dark-factory](https://github.com/bqpedrosa/dark-factory)),
general procedures are the maintainer's global skill library, not pinned
here, and `setup-matt-pocock-skills` is likewise global-only — this
repository keeps only its outputs, this directory.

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

- **Never edit a vendored skill.** This repository vendors no skills now,
  so the rule binds any skill it ever re-adds: a vendored skill is synced
  from its upstream (`skills-lock.json` records each hash, should one
  return); edit a skill authored in this repository, or remove a vendored
  one and write its replacement. Decomposition procedures are not vendored
  here at all: they are the factory's (`factory decompose`, ADR-0307/0308
  in dark-factory), and this repository keeps only its guardrails record
  and its tracker/label facts.
