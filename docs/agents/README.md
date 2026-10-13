# Agents here

How agent work is organised in this repository, and where each part lives.

## Three layers

| Layer | Lives in | Is |
| --- | --- | --- |
| **Skill** | `.agents/skills/<name>/SKILL.md` | A procedure. Attended, holds no credentials. |
| **Agent** | `.github/workflows/<name>.yml` + `.github/prompts/` + `.github/scripts/` | The unattended producer or judge: a trigger, a trust boundary, a gate. |
| **Record** | `docs/agents/<name>.md` | What a maintainer needs to operate an agent — setup, dispatch, labels. |

`docs/agents/` is documentation. Nothing loads it as an agent. A skill authored in this repo (rather than vendored) is a procedure too — see `.agents/skills/decompose-epic/` and `.agents/skills/implement-issue/`.

## Skill or agent?

- A human must answer something — grilling a design, settling an open decision → **skill**. No workflow file.
- It runs unattended and writes to the repo or spends credentials → **agent**: a workflow, a prompt, a gate, and its `docs/agents/<name>.md`.
- It judges rather than produces → an agent, plus an eval fixture under `.github/code-review/eval/`.
- An attended twin exists → define the procedure once and point the other side at it. `run-review.sh` loads `.agents/skills/code-review` rather than restating it.

## The agents

| Agent | Procedure | Agent (CI) | Record |
| --- | --- | --- | --- |
| Implementer, unattended | `.github/prompts/implement-issue.md`, `implement-issue-fix.md` | `implement-issue.yml` | [`implement-issue.md`](implement-issue.md) |
| Implementer, attended | `implement-issue` skill | — | this file |
| Reviewer | `code-review` skill, locally and via `run-review.sh --skill` | `code-review.yml` | [`code-review.md`](code-review.md) |
| Epic decomposition | `decompose-epic` skill | — (HITL, deliberately none) | [`decompose-epic.md`](decompose-epic.md) |

## Supporting documents

- [`test-strategy.md`](test-strategy.md) — which oracle is responsible for what.
- [`issue-tracker.md`](issue-tracker.md) — where issues live and how to fetch one.
- [`triage-labels.md`](triage-labels.md) — the label vocabulary.

## Rules

- **One fact, one home.** A skill carries the procedure; its record carries only setup, trust boundary and dispatch. If a record restates steps, cut them.
- **One name per agent.** Use the same name for the workflow, its prompt, its skill and its record. Three names are deliberately *not* renamed, because they are interfaces: the `ai-review` label, the `ai-review-verdict` sentinel, and the workflow job names that branch protection keys on.
- **Never edit a vendored skill.** `.agents/skills/*` synced from `mattpocock/skills` (`skills-lock.json` records each hash). Edit a skill authored in this repo, or remove a vendored one and write its replacement.
