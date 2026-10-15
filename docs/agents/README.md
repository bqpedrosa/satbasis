# Agents here

How agent work is organised in this repository, and where each part lives.

## Three layers

| Layer | Lives in | Is |
| --- | --- | --- |
| **Agent** | `docs/agents/<name>.md` | A role with a mandate: what a person or a trigger invokes. |
| **Procedure** | the factory (`skills/<stage>/SKILL.md`) | One step, followed by a person or by an agent. It holds no trigger and no credentials. |
| **Execution** | `factory run <id>`, `factory review <pr>` | One way a procedure is run. |

The vocabulary is in [glossary.md](glossary.md), and [adr/0002](adr/0002-agent-is-a-role.md) records why it reads this way.

`docs/agents/` is documentation. Nothing loads it as an agent. A skill authored in this repo (rather than vendored) is a procedure too — see `.agents/skills/decompose-epic/`.

## What this repository owns

The factory owns the pipeline and the review procedure. This project supplies:

- **Mechanical facts** in `factory.toml` — the base branch, the protected paths, the tracker and oracle commands, the models and the attempt budgets.
- **Standards** the work is judged against — `CONTRIBUTING.md`, `docs/design/`, and the oracles under `scripts/`.
- **Project skills** — procedures only this repository can write, such as `decompose-epic`.

It holds no review procedure and no pipeline code.

## Agent or skill?

- Is this what gets invoked — a mandate with a name → **agent**, with its `docs/agents/<name>.md`.
- Is this one procedure, run by an agent or by a person mid-flow → **skill**.
- Does it judge rather than produce → still an agent; its regression fixtures live in the factory.

## The agents

| Agent | Record | Procedures | Started by |
| --- | --- | --- | --- |
| Implementer | [`implementer.md`](implementer.md) | the factory's `gather-context`, `plan`, `implement`, `verify` and `pr` stages | `factory run <id>` |
| Reviewer | [`reviewer.md`](reviewer.md) | the factory's `review` stage | `factory review <pr>`, or the `review` stage inside a run |
| Epic decomposition | [`epic-decomposition.md`](epic-decomposition.md) | `grilling`, `domain-modeling`, `to-spec`, `to-tickets` | the `decompose-epic` skill (attended, worker) — deliberately no runner |

## Supporting documents

- [`workflow.md`](workflow.md) — the pipeline end to end, and the stage that runs each step.
- [`test-strategy.md`](test-strategy.md) — which oracle is responsible for what.
- [`principles.md`](principles.md) — the short rules the agent cites, and the retro that grows them.
- [`issue-tracker.md`](issue-tracker.md) — where issues live and how to fetch one.
- [`triage-labels.md`](triage-labels.md) — the label vocabulary.

## Rules

- **One fact, one home.** A skill carries the procedure; its record carries only setup, trust boundary and dispatch. If a record restates steps, cut them.
- **A procedure lives with the factory.** A step every project shares belongs in the factory's stage skill, not here; a project overrides one by path. What stays here is the config, the standards and the oracles.
- **A record is named for its agent.** `implementer.md` holds the Implementer, `reviewer.md` the Reviewer. One name is deliberately *not* renamed, because it is an interface: the `ai-review-verdict` sentinel.
- **Never edit a vendored skill.** `.agents/skills/*` synced from `mattpocock/skills` (`skills-lock.json` records each hash). Edit a skill authored in this repo, or remove a vendored one and write its replacement.
