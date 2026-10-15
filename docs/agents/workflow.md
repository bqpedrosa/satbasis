# The workflow, end to end

From an epic to a change that is ready for review, and every script in between. The vocabulary is in [glossary.md](glossary.md); the layers are in [README.md](README.md).

## The pipeline

```mermaid
flowchart TD
  EPIC["Epic or a one-line idea"] --> DEC["decompose-epic<br/>grilling · domain-modeling · to-spec · to-tickets"]
  DEC --> TICKET["Tickets as issues<br/>acceptance criteria · out of scope · agent:ready"]
  TICKET --> IMPL["implement-change<br/>the Implementer's workbook"]

  IMPL --> LOAD["1 · load the change<br/>issue-tracker.md, or a written description"]
  LOAD --> CTX["2 · design context<br/>select-design-context.mjs"]
  CTX --> CRIT["3 · acceptance criteria<br/>from the design, before code"]
  CRIT --> PLAN["4 · plan<br/>seam · slices · non-goals · risk"]
  PLAN --> CODE["5 · implement<br/>one criterion, one test, at a time"]
  CODE --> ORACLE["6 · oracles<br/>verify · mutation · browser · Playwright"]
  ORACLE --> PR["7 · commit + draft pull request<br/>check:commits · check:pr"]
  PR --> REVIEW["8 · review<br/>both axes, then the re-check"]
  REVIEW --> GATE{"gate: Hard = 0<br/>and the stated spec met?"}
  GATE -- "no" --> FIX["fix the findings"] --> REVIEW
  GATE -- "yes" --> READY["9 · ready for review<br/>verdict recorded on the pull request"]
```

## The steps and the scripts

| # | Step | Run by | Script or skill |
| --- | --- | --- | --- |
| — | Epic to tickets | a person, attended | `decompose-epic` (`grilling`, `domain-modeling`, `to-spec`, `to-tickets`) |
| 1 | Load the change — a ticket or a description | Implementer | `docs/agents/issue-tracker.md` for a ticket; `ASK:` when it is ambiguous |
| 2 | Assemble the design context | Implementer | `node .github/scripts/select-design-context.mjs .` |
| 3 | Write the acceptance criteria | Implementer | `CONTRIBUTING.md` §8.5 |
| 4 | Plan the change | Implementer | the factory's `plan` stage (`codebase-design`, `prototype`) |
| 5 | Implement in slices | Implementer | — |
| 6 | Verify | Implementer | `pnpm verify`; `stryker run stryker.pull-request.config.json --mutate "<changed files>"`; Chrome DevTools MCP for `apps/web`; `pnpm test:integration` |
| 7 | Commit and open a draft | Implementer | `pnpm check:commits`, `pnpm check:pr` |
| 8 | Review | Reviewer | `review-pr` over `build-review-diff.sh`, `run-review.sh`, `check-verdict.sh` |
| 9 | Record the verdict, then mark ready | Reviewer | `post-review.sh`, `record-metrics.sh` |

`AGENTS.md` and [CONTRIBUTING.md](../../CONTRIBUTING.md) are the sources of truth for the standards each step applies.

## The review harness

The `review-pr` procedure sequences four steps: `build-review-diff.sh` produces the diff, `run-review.sh` runs the two axes as separate processes, `check-verdict.sh` applies the gate, and `eval-review.sh` scores the reviewer when its own files moved. The scripts divide cleanly: `run-review.sh` and `run-adversarial.sh` only **sequence** the model, while `parse-verdict.sh` turns prose into counts, `merge-review.sh` joins the axes and `check-verdict.sh` decides. The deciding scripts are deterministic, and the fixtures in `.github/code-review/eval/` score the review they produce; the execution scripts are not.

```mermaid
flowchart LR
  B["build-review-diff.sh<br/>merge-base…HEAD, filtered"] --> RUN

  subgraph RUN["run-review.sh · execution script"]
    direction TB
    STD["Standards axis<br/>pi · worker posture"]
    SPEC["Spec axis<br/>pi · worker posture"]
  end

  RUN --> PARSE["parse-verdict.sh<br/>prose to counts"]
  PARSE --> MERGE["merge-review.sh<br/>joins the two axes"]
  MERGE --> ADV["run-adversarial.sh<br/>may only lower the counts"]
  ADV --> CHECK{"check-verdict.sh<br/>Hard = 0 and Spec met?"}

  CHECK -- "pass" --> POST["post-review.sh<br/>upsert the marker comment"]
  POST --> REC["record-metrics.sh<br/>one line in the trail"]
  CHECK -- "fail" --> FIX["fix, then run the review again"]

  EVAL["eval-review.sh<br/>3 fixtures in .github/code-review/eval"] -.-> CHECK
```

The harness is deterministic and scored by `.github/code-review/eval/`; the execution script is not. [ADR-0006](adr/0006-a-harness-is-deterministic-and-an-execution-script-only-sequences.md) records why the line matters. The gate is in [reviewer.md](reviewer.md): a `Hard` finding, or an unmet spec against a stated one, blocks; `Judgement` smells never do.

## One procedure, two executions

A step that needs a decision **emits** it; the execution **binds** it. An attended run turns it into a question; an unattended one escalates and stops. Nothing in the workbook assumes which.

```mermaid
flowchart TD
  STEP["A workbook step"] --> ASK{"Does it need a human decision?"}
  ASK -- "no" --> GO["continue"]
  ASK -- "yes" --> OUT["ASK: the question and the decision it needs"]

  OUT --> ATT["Attended — a person answers in the terminal"]
  OUT --> UN["Unattended — write $AGENT_DIR/blocked.txt and stop"]

  ATT --> ART["Artifacts the execution places:<br/>the plan · the commit · the pull request"]
  UN --> ART
```

[ADR-0007](adr/0007-a-procedure-states-decisions-and-emits-asks.md) records the invariant. It is what makes a future unattended execution — a dark factory — a new binding rather than a rewrite.

## The oracles

Which step decides what, and what each is blind to, is in [test-strategy.md](test-strategy.md). The short version:

```mermaid
flowchart LR
  CH["A change"] --> V["pnpm verify"]
  CH --> SEC["pnpm security"]
  CH --> MU["mutation on the changed files"]
  CH --> BR["Chrome DevTools MCP"]
  CH --> PW["Playwright"]
  CH --> AX["Standards axis + Spec axis"]
  V --> D{"every oracle green<br/>and no Hard?"}
  MU --> D
  BR --> D
  PW --> D
  AX --> D
```

| Oracle | Decides |
| --- | --- |
| `pnpm verify` | Lint, typecheck, boundaries, unit tests |
| `pnpm security` | Dependency audit, semgrep, and a gitleaks secret scan |
| Mutation (changed files) | Behaviour the code has but no test asserts |
| Chrome DevTools MCP | The running app's console, network and layout |
| Playwright | User-visible flows in `apps/web` |
| Standards axis | A diff that contradicts an ADR or a specification |
| Spec axis | A diff that does not implement the pull request's acceptance criteria |

## Where each thing lives

| Thing | Home |
| --- | --- |
| Agent records | `docs/agents/<name>.md` |
| Procedures | `.agents/skills/<name>/SKILL.md` |
| Prompt fragments | `.github/prompts/` |
| Deciding scripts | `.github/scripts/` (the harness) |
| Execution scripts | `.github/scripts/run-review.sh`, `run-agent-loop.sh` |
| Reviewer's regression fixtures | `.github/code-review/eval/` |
| Principles | [principles.md](principles.md) |
| Decisions | [adr/](adr/) |
