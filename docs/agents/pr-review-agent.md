# AI pull request review agent

`.github/workflows/ai-pr-review.yml` reviews pull requests with `pi` running the vendored `code-review` skill on `deepseek-flash`. It is an opt-in quality gate: a labelled pull request fails the check when the reviewer finds a `Hard` breach, and the report is written to the job summary instead of a comment.

## What it reviews

The skill reviews a diff along two independent axes:

- **Standards** — does the diff follow the standards documented in `CONTRIBUTING.md`, plus the code-smell baseline carried by the skill? Cites a section per finding.
- **Spec** — does the diff implement what the pull request description asked for? Needs a description, see below.

The axes are deliberately separate: code can pass one and fail the other. The agent runs them sequentially in one session (pi has no sub-agents) and never reranks findings across them. The skill itself is vendored verbatim at `.agents/skills/code-review/`, so `npx skills update` stays diffable; harness adaptations live in `.github/prompts/review.md`.

## Spec source

The spec is the pull request description. The workflow writes it to `.review/pr-description.md` (title, body and URL) before the review runs.

When the description states no intent, the Spec axis reports `No spec available.` rather than guessing. Use the pull request template's `Acceptance criteria` and `Out of scope` sections to give it something to check. See [issue-tracker.md](issue-tracker.md) for fetching issues during a local review.

## Quality gate

- The check fails when the verdict reports one or more `Hard` findings. `Hard` is a documented-standard breach, so it blocks.
- `Judgement` smells and `Spec` findings are written to the job summary but do not fail the check. They are judgement calls, and gating on them would make the check noisy.
- The full report and the coverage note are written to the job summary, so the workflow never comments on the pull request.
- Removing the `ai-review` label skips the workflow. That is the documented override.

## When it runs

The `ai-review` label is required. A pull request without it is never reviewed.

| Pull request event | Runs? |
| --- | --- |
| Labeled `ai-review` | Yes, unless a skip condition below applies |
| Opened, reopened or marked ready for review with the label present | Yes |
| Synchronized (new push) with the label present | Yes |
| Unlabeled `ai-review` | No — the run is skipped and the check passes |

Skip conditions, all required to be false:

- The pull request is a draft.
- The head branch is in a fork.

`ai-review` is the only label. Add it to run the gate on the pull request and every later push; remove it to stop the gate.

## Cost controls

- `concurrency` cancels an in-flight run when a new push arrives, so a burst of pushes costs one run.
- Lockfiles, generated files, binaries, images, fonts and source maps never reach the model.
- A single file over 800 changed lines is skipped and listed under `Coverage`.
- Over 5,000 changed lines total, the remaining files are skipped and listed under `Coverage`. The review still runs on what fits.
- One model call, no sub-agents, `--thinking high`.
- The job summary carries the report and the coverage note; nothing is posted to the pull request.

## Isolation

The review step runs pi with every discovery channel disabled and a tool allowlist:

```
--tools read,grep,find,ls --no-skills --no-extensions --no-prompt-templates --no-context-files
```

- The agent can read the checkout but cannot run a shell, write, or edit. With no shell there is no path from the diff to the job's environment.
- `--no-context-files` matters: `AGENTS.md` is loaded even in an untrusted project, so without it a pull request could add instruction files that steer the reviewer.
- `--no-extensions` and the absence of `--approve` keep project-supplied code from executing. The skill is loaded with an explicit `--skill` path, which does not require project trust.
- `persist-credentials: false` on checkout keeps the GitHub token out of the checkout's git config, so the PR-supplied scripts in `.github/scripts/` cannot read it.
- The review step's environment holds only `DEEPSEEK_API_KEY`. `GITHUB_TOKEN` is confined to the two steps that need it — the base-branch fetch and the pull request description fetch — and is absent from `Build reviewable diff` and `Run review`.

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

`run-review.sh` holds the single copy of the model flags, so a dry run and CI cannot drift apart. `check-verdict.sh` applies the gate locally: it reads `.review/verdict.env` and exits non-zero when `HARD > 0`.

## Verifying the pipeline

Push to a branch, open a pull request and add the `ai-review` label. The check fails when the reviewer finds a `Hard` breach. Read the report in the job summary (or the review step's log) and the line printed by `build-review-diff.sh`.

## Evaluation fixture

`test/ai-review-fixture` (PR #13) is a deliberately flawed change used to score the agent. Five files under `apps/web/src/lib/` seed known breaches: §5.4 exchange secrets inside `apps/web`, §5.5 raw `process.env`, §4.5 `enum`, §4.6 default export, §4.1 `interface` for component props, §4.4 PascalCase filename, §4.2 `on` prefix on a pure function, §4.3 an incomplete offset envelope. The spec states four requirements, of which one is implemented with the wrong separator and three are unmet, plus two declared out-of-scope additions and one silently ignored `feeSats` field.

`.github/workflows/ai-review-eval.yml` runs this fixture as a **quality gate on the reviewer itself**, not a pull request comment. It runs on `workflow_dispatch` only — run it before changing the prompt, skill, model or review scripts, because the model reports some findings inconsistently and a standing schedule would be noise. If the reviewer drops a known finding the check fails and uploads `.review/agent-output.md` and `.review/verdict.env` for debugging. Run it locally with `OUT_DIR=.review bash .github/scripts/eval-review.sh`.

The fixture is pinned under `.github/ai-review/eval/`, so the gate needs no live pull request and always runs the current agent code against a fixed diff:

- `fixture.env` — the fixture branch and the pinned base/head commits.
- `pr-description.md` — the fixture spec.
- `expected-findings.json` — the eight `§` citations and four requirement checks that must appear, plus optional findings that only warn. `minHard` and `minSpec` guard the verdict counts.

`.github/scripts/eval-review.sh` runs `build-review-diff.sh` against the pinned commits to build `.review/diff.patch` and `.review/commit-log.txt` — the same inputs production builds from a pull request — then runs the same `run-review.sh`. `.github/scripts/eval-assert.mjs` asserts against the report and the `verdict.env` written by `parse-verdict.sh`. See [the fixture README](../../.github/ai-review/eval/README.md) to move the pin.

The gate requires the six clearest seeded breaches (`§4.1`, `§4.3`, `§4.5`, `§4.6`, `§5.4`, `§5.5`) and the four requirement mismatches. Three probes are optional and only warn, because the model reports them inconsistently: `§4.2` (`on` prefix) and `§4.4` (PascalCase filename) were each missed on one run, and the ignored `feeSats` field was missed on another. A reviewer that stops finding the required six, or drops a requirement, fails the gate.
