# Reviewer

The reviewer agent judges a change along two independent axes — Standards and Spec — and reports one machine-readable verdict. It runs the vendored `code-review` procedure, [`.agents/skills/code-review/SKILL.md`](../../.agents/skills/code-review/SKILL.md), with `.github/scripts/run-review.sh` as the execution script and `parse-verdict.sh`, `merge-review.sh` and `check-verdict.sh` as the harness that decides.

One execution, one harness:

| Execution | Posture | Started by |
| --- | --- | --- |
| Attended, on a worker | `worker` | the [`review-pr`](../../.agents/skills/review-pr/SKILL.md) procedure, or `/skill:review-pr` |
| The reviewer's own regression eval | `isolated` | [`eval-review.sh`](../../.github/scripts/eval-review.sh), which pins the posture for itself |

`CONTRIBUTING.md` §3.3 carries the rule: run the review before marking a pull request ready for review, and record its verdict on the pull request. The report goes up as one comment, found by its marker, so the findings live on the diff.

## What it reviews

- **Standards** — does the diff follow the standards documented in `CONTRIBUTING.md`, the specification documents, and the accepted architecture decision records, plus the code-smell baseline carried by the skill? Cites a section, a document path or `ADR-NNNN` per finding. A diff that contradicts a specification, or only partly implements one, is `Hard`; so is an accepted decision record edited in place.
- **Spec** — does the diff implement what the pull request description asked for? Needs a description, see below.

The axes are deliberately separate: code can pass one and fail the other. Each runs as its own `pi` process — both on `deepseek-flash` by default, `STANDARDS_MODEL` and `SPEC_MODEL` to change that — so one axis cannot colour the other, and neither is reranked. The skill is vendored verbatim, so `npx skills update` stays diffable; the harness splits the prompt into a shared file, a posture file, and one file per axis under `.github/prompts/`.

## Spec source

Two sources, one per axis.

The Spec axis is judged against the pull request description. The workflow or the `review-pr` procedure writes it to `.review/pr-description.md` (title, body and URL) before the review runs.

The Standards axis is judged against the design context: the architecture decision records under `docs/design/adr/` and the specification documents under `docs/design/` — the glossary, `strike-csv.md` and the field lists. `.github/scripts/select-design-context.mjs` selects them for the changed paths, most relevant first, inside a prompt budget, and `run-review.sh` supplies them under `DESIGN CONTEXT`. The adversarial pass gets them too, so a finding that quotes one is not retracted as untraceable. Under the `worker` posture that selection is a starting point rather than a boundary: the reviewer can read any document it wants and is told to cite what it checked.

Derive the criteria for a change from the same context before writing code; see [test-strategy.md](test-strategy.md) and `CONTRIBUTING.md` §8.5.

When the description states no intent, the Spec axis reports `No spec available.` rather than guessing. Use the pull request template's `Acceptance criteria` and `Out of scope` sections to give it something to check. See [issue-tracker.md](issue-tracker.md) for fetching issues during a local review.

## Quality gate

- The gate fails on one or more `Hard` findings. `Hard` is a documented-standard breach, so it blocks.
- The gate also fails when the Spec axis reports a finding and the pull request description states intent (`specPresent` is `true`). An unmet acceptance criterion blocks; a description with no acceptance criteria does not, because there is nothing to hold it to.
- `Judgement` smells never fail the gate. They are judgement calls, and gating on them would make the review noisy.
- `check-verdict.sh` applies all of this and exits non-zero on failure. The report and the coverage note are written to the job summary when `GITHUB_STEP_SUMMARY` is set, and to stdout otherwise.
- A change that touches a protected path cannot be skipped, because there is nothing left to skip it: the attended execution runs when a person decides it should.

## The two postures

The harness is identical either way. `REVIEW_POSTURE` selects one prompt file and one flag set:

| | `isolated` | `worker` |
| --- | --- | --- |
| Tools | `--no-tools` | read, search, run |
| Context files (`AGENTS.md`) | `--no-context-files` | loaded |
| Skills | one explicit `--skill`, discovered ones off | same |
| Extensions | off | off |
| Thinking | `medium` | `high` |
| Diff size budget | `PER_FILE_LINES` 800, `TOTAL_CHANGED_LINES` 5000 | none |
| Trusted because | the input is untrusted | the checkout is yours |

The default is `worker`, because the common case is an attended review over your own checkout. The narrow posture belongs to the reviewer's own regression eval, which pins it so a fixture is scored without repository access; a hand run does not inherit a constraint it did not ask for. `REVIEW_THINKING`, `STANDARDS_MODEL` and `SPEC_MODEL` override per run.

A posture changes only what the reviewer may rely on, never the arithmetic: `parse-verdict.sh` writes `verdict.env`, `merge-review.sh` joins the axes, `run-adversarial.sh` may only lower the counts, and `check-verdict.sh` decides. Both scripts resolve the posture through `resolve_posture` in `.github/scripts/lib.sh`, so the two cannot drift.

An unknown `REVIEW_POSTURE` is an error rather than a silent fallback, because falling back to the wrong posture is the one failure that would change a verdict without changing a finding.

## When it runs

Before `ready_for_review`, and again after any change that could move a finding. There is no threshold, no label and no decision step: the attended execution runs when a person decides it should.

The `ai-review` label and its 200-line rule are gone with the CI trigger; `ai-review-verdict` stays, because it is an interface.

## Running it

[`review-pr`](../../.agents/skills/review-pr/SKILL.md) is the procedure; the steps are there. One entry point, driven by hand:

```bash
bash .github/scripts/review-pr.sh <n>          # build, run, gate, score the reviewer
bash .github/scripts/review-pr.sh <n> --post   # + post the comment and record the verdict
```

`review-pr.sh` holds the sequence, `run-review.sh` the flags for both postures and `check-verdict.sh` the gate, so a hand run and the skill cannot drift apart. The reviewer's eval runs under `.review/eval/`, never over `.review/`, so a fixture's report cannot become the one a `--post` run sends to the pull request.

## Cost

No runner minutes. The tokens are the same account either way, and a `worker` run spends more of them than an `isolated` run, by design: it explores to verify rather than judging from a pre-baked context, and it thinks harder. Budget with `REVIEW_THINKING`, `STANDARDS_MODEL` and `SPEC_MODEL` when a run should be cheaper.

The diff filters in `build-review-diff.sh` keep lockfiles, binaries, assets and source maps away from the model in both postures. The size budgets do not apply — `PER_FILE_LINES` and `TOTAL_CHANGED_LINES` are unset unless the caller sets them, so a review over your own checkout gets every file the filters let through. The adversarial pass still runs only when there is something to retract.

## Scoring the reviewer

`.github/code-review/eval/` holds three self-contained regression cases used to score the reviewer when the prompt, skill, model or scripts change. Each case commits its own inputs, so the eval needs no live pull request and no fixture branch:

- `diff.patch` and `commit-log.txt` — the exact reviewable input, generated once with `build-review-diff.sh` and committed.
- `pr-description.md` — the spec the Spec axis is judged against.
- `expected-findings.json` — the findings that must appear, plus the count bounds.
- `fixture.env` — only `CASE_NAME`, used to name the archived report.

The `dirty` case is a deliberately flawed change: five files under `apps/web/src/lib/` seed known breaches (§5.4 exchange secrets in `apps/web`, §5.5 raw `process.env`, §4.5 `enum`, §4.6 default export, §4.1 `interface` for component props, §4.4 PascalCase filename, §4.2 `on` prefix on a pure function, §4.3 an incomplete offset envelope), and the spec states four requirements of which three are unmet. It asserts recall: `minHard`/`minSpec` require the reviewer to keep finding the seeded problems. `§4.1`, `§4.4` (PascalCase filename), `§4.5` and `§4.6` are now Biome lint rules, so they are outside the review's remit and no longer required of it.

The `clean` case is a change with nothing wrong, and asserts the opposite: `maxHard`/`maxSpec` are `0`, so a reviewer that invents findings fails. Recall alone is not enough — a gate that blocks merges is as harmful when it over-flags as when it under-flags.

The `adr-merge` case asserts that the Standards axis reads the design context. Its pull request description is deliberately silent on the rule, so only `ADR-0014` can catch the seeded defect, and its `standards` entry requires that citation. It replays the diff that introduced the missing `externalId` guard, so the case stays valid after the defect is fixed: it scores the reviewer, not the code.

That replay is also why `eval-review.sh` pins `REVIEW_POSTURE=isolated` whatever the caller set. The fixtures describe an era the working tree no longer is, so a reviewer with repository access can reasonably prefer the diff or the tree: on `adr-merge` it finds the guard already in place and fails a case whose defect was fixed, and on `clean` it can report a pre-existing problem the diff did not introduce and break `maxHard: 0`. Repository access makes those fixtures nondeterministic, so they are scored without it.

The attended review runs the eval whenever a diff touches `.github/**`, `.agents/skills/code-review/**` or `CONTRIBUTING.md` — the files that define the reviewer — so a change to the gate is scored before it merges. The attended review is the only path that runs it: there is no workflow that scores the reviewer.

`.github/scripts/eval-review.sh` copies each case's committed `diff.patch` and `commit-log.txt` into its own directory under `.review/eval/`, runs the same `run-review.sh` production uses, and archives the merged report there. `.github/scripts/eval-assert.mjs` asserts against that report and the `verdict.env` written by `parse-verdict.sh`.

The `dirty` case requires the three seeded breaches the reviewer still decides — `§4.3` (review) and `§5.4`/`§5.5` (Semgrep, which `code-review-standards.md` does not tell it to skip) — and the four requirement mismatches. Two probes are optional and only warn, because the model reports them inconsistently: `§4.2` (`on` prefix) was missed on one run, and the ignored `feeSats` field on another. A reviewer that stops finding the required three, or drops a requirement, fails the gate; one that reports anything `Hard` on the clean case fails too. See [the fixture README](../../.github/code-review/eval/README.md).

## The isolated posture

The `isolated` posture is what the reviewer's regression eval runs under, so a fixture is scored without repository access. It is also what any future execution over untrusted input must use.

Every pass runs `pi` with discovery disabled and, under `isolated`, with no tools at all. Each axis is a single turn over the supplied description, commit list, `CONTRIBUTING.md`, design context and diff, so there is no path from the diff to the environment. `--no-context-files` is the load-bearing flag: `AGENTS.md` is loaded even in an untrusted project, so without it a diff could add instruction files that steer the reviewer. `--no-extensions` and the absence of `--approve` keep repository-supplied code from executing, and the skill is loaded by explicit `--skill` path, which does not require project trust. The review step's environment holds only `DEEPSEEK_API_KEY`.

The pull request diff remains untrusted input and can contain prompt injection.
