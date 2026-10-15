# Implementer

The Implementer takes one change and lands a reviewed change for it. It runs
attended, on a worker: a person invokes the workbook and answers when it asks.
A change is a ticket or a description with no issue.

| Part | Where |
| --- | --- |
| Workbook | [`.agents/skills/implement-change/SKILL.md`](../../.agents/skills/implement-change/SKILL.md) |
| Plan | the factory's `plan` stage (the seam, the slices, the non-goals, the riskiest unknown) |
| Review, before the pull request is marked ready | [`.agents/skills/review-pr/SKILL.md`](../../.agents/skills/review-pr/SKILL.md) |
| Issue source | [issue-tracker.md](issue-tracker.md) |
| Which oracle owns what | [test-strategy.md](test-strategy.md) |

## Starting it

Attended, on a worker:

```text
/skill:implement-change <n or a description>
```

Unattended, a worker runs `.github/scripts/run-agent-loop.sh` with `ISSUE=<n>`;
it loads the same workbook and writes an escalation to `$AGENT_DIR/blocked.txt`
instead of asking.

## Trust boundary

The attended execution holds no trigger and no credentials of its own: the
person driving it decides what is pushed. The issue body is untrusted input, so
with a person reachable the procedure asks rather than guessing.

The procedure stops and asks before a protected path — anything under
`.github/`, `scripts/` or `.agents/`, `AGENTS.md`, `CONTRIBUTING.md`,
`biome.json`, any `stryker*.config.json` or `vitest*.config.*`, or anything
under `docs/design/adr/` — because a change there is a maintainer's decision,
not the implementer's.
