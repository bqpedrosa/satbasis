# Agents here

How agent work is organised in this repository, and where each part lives.

## Three layers

| Layer | Lives in | Is |
| --- | --- | --- |
| **Agent** | `docs/agents/<name>.md` | A role with a mandate: what a person or a trigger invokes. It composes skills. |
| **Skill** | `.agents/skills/<name>/SKILL.md` | One procedure, followed by a person mid-flow or by an agent. It holds no trigger and no credentials. |
| **Execution** | `.github/workflows/<name>.yml` + `.github/prompts/` + `.github/scripts/`, or a worker on a machine | One way an agent is run. |

The vocabulary is in [glossary.md](glossary.md), and [adr/0002](adr/0002-agent-is-a-role.md) records why it reads this way.

`docs/agents/` is documentation. Nothing loads it as an agent. A skill authored in this repo (rather than vendored) is a procedure too — see `.agents/skills/decompose-epic/` and `.agents/skills/implement-change/`.

## Execution

Where an execution runs and who is reachable are independent of each other, and so is the trust in its input:

| | **Worker** — a machine, under Orca | **Runner** — GitHub-hosted CI |
| --- | --- | --- |
| **Attended** — a person can answer | a worker started from a phone; it asks in its terminal | a `workflow_dispatch` someone is watching |
| **Unattended** — nobody answers | a scripted or scheduled worker | the default for the workflows here |

An unattended execution holds the trigger and the credentials; an attended one holds neither. That is the property the isolation rules in [reviewer.md](reviewer.md) rest on. Untrusted input is a third, separate property: a pull request's diff can carry instructions that steer a reviewer, so the `isolated` posture supplies no tools and no context files, and the same harness on a worker over your own checkout does not need it.

## Agent or skill?

- Is this what gets invoked — a mandate with a name, and possibly several procedures under it → **agent**, with its `docs/agents/<name>.md`.
- Is this one procedure, run by an agent or by a person mid-flow → **skill**.
- Does it judge rather than produce → still an agent, plus an eval fixture under `.github/code-review/eval/`.
- One agent, several executions → define the procedure once and point every execution at it. `run-review.sh` loads `.agents/skills/code-review` rather than restating it.

## The agents

| Agent | Record | Procedures | Executions |
| --- | --- | --- | --- |
| Implementer | [`implementer.md`](implementer.md) | `implement-change`, `code-review`; the factory's `plan` stage | the `implement-change` skill (attended, worker) · `run-agent-loop.sh` (unattended, dormant until a worker calls it) |
| Reviewer | [`reviewer.md`](reviewer.md) | `code-review`, `review-pr` | the `review-pr` skill (attended, worker) |
| Epic decomposition | [`epic-decomposition.md`](epic-decomposition.md) | `grilling`, `domain-modeling`, `to-spec`, `to-tickets` | the `decompose-epic` skill (attended, worker) — deliberately no runner |

## Supporting documents

- [`workflow.md`](workflow.md) — the pipeline end to end, with the scripts each step runs.
- [`test-strategy.md`](test-strategy.md) — which oracle is responsible for what.
- [`principles.md`](principles.md) — the short rules the agent cites, and the retro that grows them.
- [`issue-tracker.md`](issue-tracker.md) — where issues live and how to fetch one.
- [`triage-labels.md`](triage-labels.md) — the label vocabulary.

## Rules

- **One fact, one home.** A skill carries the procedure; its record carries only setup, trust boundary and dispatch. If a record restates steps, cut them.
- **A record is named for its agent.** `implementer.md` holds the Implementer, `reviewer.md` the Reviewer; a skill is named for the procedure it runs, which differs (`implement-change`). One name is deliberately *not* renamed, because it is an interface: the `ai-review-verdict` sentinel. The `ai-review` label retires with the CI trigger, see [adr/0001](adr/0001-review-runs-attended-on-a-worker.md).
- **Never edit a vendored skill.** `.agents/skills/*` synced from `mattpocock/skills` (`skills-lock.json` records each hash). Edit a skill authored in this repo, or remove a vendored one and write its replacement. A vendored skill written for another harness may name a tool this one does not have; point the invocation at it from here rather than patching it.
