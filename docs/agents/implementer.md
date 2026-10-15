# Implementer

The Implementer takes one change and lands a reviewed change for it. The factory
runs the pipeline; a person starts it and answers when it blocks. A change is a
ticket or a description with no issue.

| Part | Where |
| --- | --- |
| Pipeline | the factory's `gather-context`, `plan`, `implement`, `verify` and `pr` stages |
| Plan | the factory's `plan` stage (the seam, the slices, the non-goals, the riskiest unknown) |
| Review, before the pull request is marked ready | `factory review <pr>` |
| Issue source | [issue-tracker.md](issue-tracker.md) |
| Which oracle owns what | [test-strategy.md](test-strategy.md) |

## Starting it

On a worker, attended:

```text
factory run <id>
```

The factory stops at the plan gate for a person's approval, and at any blocker
it cannot answer from the repository. An unattended worker runs the same command;
a blocker is written to the run's directory instead of asked.

## Trust boundary

The run holds the credentials the project configured; a person decides what is
pushed. The issue body is untrusted input, so with a person reachable the
procedure asks rather than guessing.

The procedure stops and asks before a protected path — the list is
`protectedPaths` in `factory.toml` — because a change there is a maintainer's
decision, not the implementer's.
