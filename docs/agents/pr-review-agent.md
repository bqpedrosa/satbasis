# AI pull request review agent

`.github/workflows/ai-pr-review.yml` reviews pull requests with `pi` running one axis at a time against the vendored `code-review` skill. It is an opt-in quality gate: a labelled pull request fails the check when the reviewer finds a `Hard` breach, or a `Spec` finding against a stated spec. The report is written to the job summary and upserted as a single pull request comment.

## What it reviews

The skill reviews a diff along two independent axes:

- **Standards** — does the diff follow the standards documented in `CONTRIBUTING.md`, the specification documents, and the accepted architecture decision records, plus the code-smell baseline carried by the skill? Cites a section, a document path or `ADR-NNNN` per finding. A diff that contradicts a specification, or only partly implements one, is `Hard`; so is an accepted decision record edited in place.
- **Spec** — does the diff implement what the pull request description asked for? Needs a description, see below.

The axes are deliberately separate: code can pass one and fail the other. Each axis runs as its own `pi` session — both on `deepseek-flash` — so one axis cannot colour the other, and neither is reranked. The skill itself is vendored verbatim at `.agents/skills/code-review/`, so `npx skills update` stays diffable; the harness splits the prompt into a shared file plus one file per axis under `.github/prompts/`.

## Spec source

Two sources, one per axis.

The Spec axis is judged against the pull request description. The workflow writes it to `.review/pr-description.md` (title, body and URL) before the review runs.

The Standards axis is judged against the design context: the architecture decision records under `docs/design/adr/` and the specification documents under `docs/design/` — the glossary, `strike-csv.md` and the field lists. `.github/scripts/select-design-context.mjs` selects them for the changed paths, most relevant first, inside a prompt budget, and `run-review.sh` supplies them under `DESIGN CONTEXT`. The adversarial pass gets them too, so a finding that quotes one is not retracted as untraceable. Derive the criteria for a change from the same context before writing code; see [test-strategy.md](test-strategy.md) and `CONTRIBUTING.md` §8.5.

When the description states no intent, the Spec axis reports `No spec available.` rather than guessing. Use the pull request template's `Acceptance criteria` and `Out of scope` sections to give it something to check. See [issue-tracker.md](issue-tracker.md) for fetching issues during a local review.

## Quality gate

- The check fails when the verdict reports one or more `Hard` findings. `Hard` is a documented-standard breach, so it blocks.
- The check also fails when the Spec axis reports a finding and the pull request description states intent (`specPresent` is `true`). An unmet acceptance criterion blocks; a description with no acceptance criteria does not, because there is nothing to hold it to.
- `Judgement` smells never fail the check. They are judgement calls, and gating on them would make the check noisy.
- After the gate runs, the report and the coverage note are written to the job summary and upserted as one pull request comment (find by marker, then update or create), so the findings live on the diff.
- A change that touches a protected path cannot skip the review. Only a change that touches none of them and is small is skipped, and the skip is written into the report and the job summary.

## When it runs

The job always runs, so the check always reports a verdict. Whether it spends money is decided by `decide-review.sh`, which reads the changed files and the labels:

| Condition | Review runs? |
| --- | --- |
| The change touches a path listed as protected in `.github/CODEOWNERS` | Yes, and cannot be skipped |
| The pull request carries the `ai-review` label | Yes |
| The change is over 200 added plus removed lines | Yes |
| None of the above | No — a passing verdict and a skipped note are written instead |

The label is additive only. It used to be the override: removing it skipped the gate, which anyone able to label a pull request could do, including an agent acting on its own change.

The job is skipped entirely, and the check reports nothing, when:

- The pull request is a draft.
- The head branch is in a fork.

## Cost controls

- `concurrency` cancels an in-flight run when a new push arrives, so a burst of pushes costs one run.
- Lockfiles, generated files, binaries, images, fonts and source maps never reach the model.
- A single file over 800 changed lines is skipped and listed under `Coverage`.
- Over 5,000 changed lines total, the remaining files are skipped and listed under `Coverage`. The review still runs on what fits.
- Every paid step sits behind the decision step: the API key check, the base-branch fetch, the diff build, the model calls and the `pi` install. A skipped review costs nothing but the runner.
- Two single-turn calls with no tools, one per axis, run concurrently, no sub-agents, `--thinking medium`. Each is given the description, the commit list, `CONTRIBUTING.md`, the design context and the diff. When `ADVERSARIAL=1` and the review found anything, a third single-turn no-tools call on `deepseek-flash` is given the report, the description and the diff, and may only lower the counts; it is skipped when there is nothing to retract, and its failure warns without blocking the gate.
- The job summary carries the report and the coverage note, and the same report is upserted as a single pull request comment.

## Isolation

Every pass runs pi with every discovery channel disabled and no tools at all:

```
--no-tools --no-skills --no-extensions --no-prompt-templates --no-context-files
```

- Each axis is a single turn over the supplied description, commit list, `CONTRIBUTING.md`, design context and diff. The model cannot read the checkout, run a shell, write or edit, so there is no path from the diff to the job's environment.
- The adversarial pass is likewise a single turn with no tools, fed the report, the description and the diff.
- `--no-context-files` matters: `AGENTS.md` is loaded even in an untrusted project, so without it a pull request could add instruction files that steer the reviewer.
- `--no-extensions` and the absence of `--approve` keep project-supplied code from executing. The skill is loaded with an explicit `--skill` path, which does not require project trust.
- `persist-credentials: false` on checkout keeps the GitHub token out of the checkout's git config, so the PR-supplied scripts in `.github/scripts/` cannot read it.
- The review step's environment holds only `DEEPSEEK_API_KEY`. `GITHUB_TOKEN` is confined to the three steps that need it — the base-branch fetch, the pull request description fetch, and the comment step — and is absent from `Build reviewable diff` and `Run review`.

### Residual risk

For `pull_request` events GitHub runs the workflow file from the **head** branch. Anyone able to push a branch in this repository can therefore edit the workflow itself and run arbitrary code with the job's secrets. The head-repo guard blocks forks, so this reduces to trusting branch authors, which for this repository is the intent. If that changes, move the review to `pull_request_target` with a workflow file that never checks out and executes head-branch code.

The pull request diff remains untrusted input and can contain prompt injection.

## Local dry run

```bash
OUT_DIR=.review BASE_REF=master bash .github/scripts/build-review-diff.sh
GH_TOKEN="$(gh auth token)" gh pr view <n> --repo <owner/repo> --json title,body,url > .review/pr-description.md
cat .review/stats.env && cat .review/commit-log.txt && cat .review/pr-description.md
OUT_DIR=.review DEEPSEEK_API_KEY=<key> bash .github/scripts/run-review.sh
cat .review/agent-output.md
```

`run-review.sh` holds the model flags for both axes, runs them and merges their reports into `.review/agent-output.md` and `.review/verdict.env`, so a dry run and CI cannot drift apart. `check-verdict.sh` applies the gate locally: it exits non-zero on a `Hard` finding, or on a `Spec` finding when `SPEC_PRESENT=true`.

## Verifying the pipeline

Push to a branch, open a pull request and add the `ai-review` label. The check fails when the reviewer finds a `Hard` breach or an unmet spec. Read the report on the pull request comment, in the job summary, or in the review step's log, alongside the line printed by `build-review-diff.sh`.

## Evaluation fixture

`.github/ai-review/eval/` holds three self-contained regression cases used to score the reviewer when the prompt, skill, model or scripts change. Each case commits its own inputs, so the gate needs no live pull request and no fixture branch:

- `diff.patch` and `commit-log.txt` — the exact reviewable input, generated once with `build-review-diff.sh` and committed.
- `pr-description.md` — the spec the Spec axis is judged against.
- `expected-findings.json` — the findings that must appear, plus the count bounds.
- `fixture.env` — only `CASE_NAME`, used to name the archived report.

The `dirty` case is a deliberately flawed change: five files under `apps/web/src/lib/` seed known breaches (§5.4 exchange secrets in `apps/web`, §5.5 raw `process.env`, §4.5 `enum`, §4.6 default export, §4.1 `interface` for component props, §4.4 PascalCase filename, §4.2 `on` prefix on a pure function, §4.3 an incomplete offset envelope), and the spec states four requirements of which three are unmet. It asserts recall: `minHard`/`minSpec` require the reviewer to keep finding the seeded problems. `§4.1`, `§4.4` (PascalCase filename), `§4.5` and `§4.6` are now Biome lint rules, so they are outside the review's remit and no longer required of it.

The `clean` case is a change with nothing wrong, and asserts the opposite: `maxHard`/`maxSpec` are `0`, so a reviewer that invents findings fails. Recall alone is not enough — a gate that blocks merges is as harmful when it over-flags as when it under-flags.

The `adr-merge` case asserts that the Standards axis reads the design context. Its pull request description is deliberately silent on the rule, so only `ADR-0014` can catch the seeded defect, and its `standards` entry requires that citation. It replays the diff that introduced the missing `externalId` guard, so the case stays valid after the defect is fixed: it scores the reviewer, not the code.

`.github/workflows/ai-review-eval.yml` runs every case on `workflow_dispatch` and on any pull request that touches `.github/**`, `.agents/skills/code-review/**` or `CONTRIBUTING.md` — the files that define the reviewer — so a change to the gate is scored before it merges. It is a quality gate on the reviewer itself, not a product check. A failure uploads the reports under `.review/cases/`.

`.github/scripts/eval-review.sh` copies each case's committed `diff.patch` and `commit-log.txt` into `.review/`, runs the same `run-review.sh` production uses, and archives the merged report. `.github/scripts/eval-assert.mjs` asserts against that report and the `verdict.env` written by `parse-verdict.sh`.

The `dirty` case requires the three seeded breaches the reviewer still decides — `§4.3` (review) and `§5.4`/`§5.5` (Semgrep, which `review-standards.md` does not tell it to skip) — and the four requirement mismatches. Two probes are optional and only warn, because the model reports them inconsistently: `§4.2` (`on` prefix) was missed on one run, and the ignored `feeSats` field on another. A reviewer that stops finding the required three, or drops a requirement, fails the gate; one that reports anything `Hard` on the clean case fails too. See [the fixture README](../../.github/ai-review/eval/README.md).
