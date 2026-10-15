# Reviewer

The reviewer judges a change along two independent axes — Standards and Spec —
and reports one machine-readable verdict. The procedure is the factory's: the
`review` stage skill, loaded by the `review` stage inside a run and by
`factory review <pr>`. zk-sats supplies the standards and the config; it holds no
review procedure of its own.

`CONTRIBUTING.md` §3.3 carries the rule: run the review before marking a pull
request ready for review, and record its verdict on the pull request. The report
goes up as one comment, found by its marker, so the findings live on the diff.

## What it reviews

- **Standards** — does the diff follow the standards documented in
  `CONTRIBUTING.md`, the specification documents, and the accepted architecture
  decision records, plus the code-smell baseline carried by the skill? Cites a
  section, a document path or `ADR-NNNN` per finding. A diff that contradicts a
  specification, or only partly implements one, is `Hard`; a baseline smell is
  `Judgement`.
- **Spec** — does the diff implement what the intent asked for? Needs an intent,
  see below.

The axes are deliberately separate: code can pass one and fail the other. Each
runs as its own `pi` process, so one cannot colour the other.

## The two ways it runs

| Run | What it reads | Started by |
| --- | --- | --- |
| In a run, before the commit | the staged diff and the run's criteria | the `review` stage, inside `factory run <id>` |
| Standalone, on an open pull request | the pull request's diff and description | `factory review <pr>` |

Both load the same skill, read the same standards and apply the same gate. The
standalone run posts its verdict; the stage routes the run.

## Spec source

- The `review` stage judges the Spec axis against the run's acceptance criteria,
  written by `gather-context`.
- `factory review <pr>` judges it against the pull request description (title,
  body and URL).

The Standards axis is judged against the design context: the architecture
decision records under `docs/design/adr/` and the specification documents under
`docs/design/`. The factory assembles it in `gather-context`, ranked against the
changed paths, most relevant first. The axis may open any document it wants to
verify a finding, and is told to cite what it checked.

When the intent states none, the Spec axis reports `No spec available.` rather
than guessing. Use the pull request template's `Acceptance criteria` and
`Out of scope` sections to give it something to check.

## Quality gate

- The gate fails on one or more `Hard` findings. `Hard` is a documented-standard
  breach, so it blocks.
- The gate also fails when the Spec axis reports a finding and the intent states
  a spec (`specPresent` is `true`). An unmet acceptance criterion blocks; an
  intent with no criteria does not.
- `Judgement` smells never fail the gate. They are judgement calls, and gating
  on them would make the review noisy.
- The factory's `reviewGate` applies this and the command exits non-zero on
  failure. The verdict travels in the `<!-- ai-review-verdict: {...} -->`
  sentinel, which is an interface and does not change.

## Cost

No runner minutes. The tokens are the same account either way. The factory's
diff filters keep lockfiles, binaries, assets and source maps away from the
model. Size budgets are the project's, set under `[review]` in `factory.toml`;
unset means every file the filters let through.

## Scoring the reviewer

The reviewer's regression fixtures live in the factory, under `fixtures/review/`,
next to the procedure they score. `factory review --eval` replays each case in
isolation — no tools, no context files — because a fixture describes a change
whose defect is already fixed in the tree, so an agent with repository access
would score a false pass.

The fixtures are the factory's and assert the factory's frozen standard, not
zk-sats'. A change to zk-sats' standards is scored by the review itself, against
this project's real `CONTRIBUTING.md` and design context.
