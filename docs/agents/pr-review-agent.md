# AI pull request review agent

`.github/workflows/ai-pr-review.yml` reviews pull requests with `pi` running the vendored `code-review` skill on `deepseek-v4-flash`, then upserts a single sticky comment on the pull request conversation tab.

## What it reviews

The skill reviews a diff along two independent axes:

- **Standards** — does the diff follow the standards documented in `CONTRIBUTING.md`, plus the code-smell baseline carried by the skill? Cites a section per finding.
- **Spec** — does the diff implement what the pull request description asked for? Needs a description, see below.

The axes are deliberately separate: code can pass one and fail the other. The agent runs them sequentially in one session (pi has no sub-agents) and never reranks findings across them. The skill itself is vendored verbatim at `.agents/skills/code-review/`, so `npx skills update` stays diffable; harness adaptations live in `.github/prompts/review.md`.

## Spec source

The spec is the pull request description. The workflow writes it to `.review/pr-description.md` (title, body and URL) before the review runs.

When the description states no intent, the Spec axis reports `No spec available.` rather than guessing. Use the pull request template's `Acceptance criteria` and `Out of scope` sections to give it something to check. See [issue-tracker.md](issue-tracker.md) for fetching issues during a local review.

## When it runs

The `ai-review` label is required. A pull request without it is never reviewed.

| Pull request event | Runs? |
| --- | --- |
| Labeled `ai-review` | Yes, unless a skip condition below applies |
| Opened, reopened or marked ready for review with the label present | Yes |
| Synchronized (new push) with the label present | Yes |

Skip conditions, all required to be false:

- The pull request is a draft.
- The head branch is in a fork.

`ai-review` is the only label. Add it to review the pull request and every later push; remove it to stop future runs.

## Cost controls

- `concurrency` cancels an in-flight run when a new push arrives, so a burst of pushes costs one run.
- Lockfiles, generated files, binaries, images, fonts and source maps never reach the model.
- A single file over 800 changed lines is skipped and listed under `Coverage`.
- Over 5,000 changed lines total, the remaining files are skipped and listed under `Coverage`. The review still runs on what fits.
- One model call, no sub-agents, `--thinking low`.
- The comment is capped at 60,000 bytes, truncated on a line boundary, because GitHub rejects comments over 65,535 bytes.
- The comment is updated in place, so the conversation tab keeps exactly one bot comment per pull request.

## Isolation

The review step runs pi with every discovery channel disabled and a tool allowlist:

```
--tools read,grep,find,ls --no-skills --no-extensions --no-prompt-templates --no-context-files
```

- The agent can read the checkout but cannot run a shell, write, or edit. With no shell there is no path from the diff to the job's environment.
- `--no-context-files` matters: `AGENTS.md` is loaded even in an untrusted project, so without it a pull request could add instruction files that steer the reviewer.
- `--no-extensions` and the absence of `--approve` keep project-supplied code from executing. The skill is loaded with an explicit `--skill` path, which does not require project trust.
- `persist-credentials: false` on checkout keeps the GitHub token out of the checkout's git config, so the PR-supplied scripts in `.github/scripts/` cannot read it.
- The review step's environment holds only `DEEPSEEK_API_KEY`. `GITHUB_TOKEN` is confined to the three steps that need it — the base-branch fetch, the pull request description fetch and the comment upsert — and is absent from `Build reviewable diff` and `Run review`.

### Residual risk

For `pull_request` events GitHub runs the workflow file from the **head** branch. Anyone able to push a branch in this repository can therefore edit the workflow itself and run arbitrary code with the job's secrets. The head-repo guard blocks forks, so this reduces to trusting branch authors, which for this repository is the intent. If that changes, move the review to `pull_request_target` with a workflow file that never checks out and executes head-branch code.

The pull request diff remains untrusted input and can contain prompt injection.

## Local dry run

```bash
OUT_DIR=.review BASE_REF=master bash .github/scripts/build-review-diff.sh
GH_TOKEN="$(gh auth token)" gh pr view <n> --repo <owner/repo> --json title,body,url > .review/pr-description.md
cat .review/stats.env && cat .review/commit-log.txt && cat .review/pr-description.md
OUT_DIR=.review DEEPSEEK_API_KEY=<key> bash .github/scripts/run-review.sh
```

`run-review.sh` holds the single copy of the model flags, so a dry run and CI cannot drift apart. `post-comment.sh` needs `REPO`, `PR_NUMBER` and `GH_TOKEN`, and talks to the live pull request.

## Verifying the pipeline

Push to a branch and open a pull request. The workflow posts one comment. Check the workflow log for the line printed by `build-review-diff.sh` and the agent output echoed by the review step.

## Evaluation fixture

`test/ai-review-fixture` (PR #13) is a deliberately flawed change used to score the agent. Five files under `apps/web/src/lib/` seed known breaches: §5.4 exchange secrets inside `apps/web`, §5.5 raw `process.env`, §4.5 `enum`, §4.6 default export, §4.1 `interface` for component props, §4.4 PascalCase filename, §4.2 `on` prefix on a pure function, §4.3 an incomplete offset envelope. The spec states four requirements, of which one is implemented with the wrong separator and three are unmet, plus two declared out-of-scope additions and one silently ignored `feeSats` field. It lives in the pull request description now; paste it there before re-running.

Expected: Standards cites all eight documented breaches with the right section; Spec catches the requirement mismatches and both scope violations.

Observed on run `35339591437`: all 8 seeded breaches cited with correct sections, 3 further real breaches that were not seeded (§5.3/§7.1 component placement, §7.5 hardcoded strings, §8.1 missing tests), 4 baseline smells correctly labelled as judgement calls, and 7 Spec findings covering every requirement, both scope items and the ignored `feeSats`. No false positives were found on review.

Two caveats when re-running. The workflow and scripts come from the pull request **head** branch, so rebase the fixture onto the current feature branch or the run exercises stale agent code. And a push only triggers a run while the `ai-review` label is on the pull request.
