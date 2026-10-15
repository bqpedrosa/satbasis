# The workflow, end to end

From an epic to a change that is ready for review. The pipeline is the factory's;
this repository supplies the config, the standards and the oracles. The
vocabulary is in [glossary.md](glossary.md); the layers are in
[README.md](README.md).

## The pipeline

```mermaid
flowchart TD
  EPIC["Epic or a one-line idea"] --> DEC["decompose-epic<br/>grilling · domain-modeling · to-spec · to-tickets"]
  DEC --> TICKET["Tickets as issues<br/>acceptance criteria · out of scope · agent:ready"]
  TICKET --> RUN["factory run &lt;id&gt;"]

  RUN --> GATHER["gather-context<br/>the change, the criteria, the design context"]
  GATHER --> PLAN["plan<br/>seam · slices · non-goals · risk"]
  PLAN --> HOLD{{"a person approves the plan"}}
  HOLD --> IMPL["implement<br/>one criterion, one test, at a time"]
  IMPL --> VERIFY["verify<br/>the project's oracle"]
  VERIFY --> REVIEW["review<br/>both axes, one verdict"]
  REVIEW --> GATE{"Hard = 0 and the stated spec met?"}
  GATE -- "no" --> IMPL
  GATE -- "yes" --> PR["pr<br/>commit and open a draft"]
  PR --> SECOND["factory review &lt;pr&gt;<br/>the second opinion, recorded"]
```

## The steps and what runs them

| # | Step | Stage | What runs |
| --- | --- | --- | --- |
| — | Epic to tickets | — | `decompose-epic` (`grilling`, `domain-modeling`, `to-spec`, `to-tickets`), attended |
| 1 | Load the change | `gather-context` | the factory reads the tracker command in `factory.toml` |
| 2 | Assemble the design context | `gather-context` | the factory's selector, ranked against the changed paths |
| 3 | Write the acceptance criteria | `gather-context` | `CONTRIBUTING.md` §8.5 |
| 4 | Plan the change | `plan` | the seam, the slices, the non-goals, the riskiest unknown |
| 5 | Implement in slices | `implement` | one criterion, its test, the minimal implementation |
| 6 | Verify | `verify` | `bash scripts/factory-verify.sh` |
| 7 | Review | `review` | both axes, then the gate |
| 8 | Commit and open a draft | `pr` | the engine owns git and the host |
| 9 | Record a second opinion | — | `factory review <pr> --post`, attended |

`AGENTS.md`, `CONTRIBUTING.md` and `docs/design/` are the sources of truth for
the standards each stage applies.

## The review

Both ways of running the review — the `review` stage and `factory review <pr>` —
load the factory's `review` skill and apply the same gate: a `Hard` finding, or
an unmet spec against a stated one, blocks; `Judgement` smells never do. The
verdict travels in the `<!-- ai-review-verdict: {...} -->` sentinel and the
factory's `reviewGate` decides.

```mermaid
flowchart LR
  CHANGE["the change<br/>staged, or a pull request diff"] --> BUILD["filter<br/>lockfiles · binaries · assets · maps"]
  BUILD --> STD["Standards axis<br/>pi process"]
  BUILD --> SPEC["Spec axis<br/>pi process"]
  STD --> MERGE["merge the counts"]
  SPEC --> MERGE
  MERGE --> GATE{"Hard = 0 and<br/>the stated spec met?"}
  GATE -- "pass" --> POST["post the comment, or advance the run"]
  GATE -- "fail" --> FIX["fix, then run the review again"]
```

The procedure, the gate and the eval live in the factory; see
[reviewer.md](reviewer.md).

## The oracles

Which step decides what, and what each is blind to, is in
[test-strategy.md](test-strategy.md). The short version:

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
| Spec axis | A diff that does not implement the acceptance criteria |

## Where each thing lives

| Thing | Home |
| --- | --- |
| Agent records | `docs/agents/<name>.md` |
| Procedures | the factory (`skills/<stage>/SKILL.md`) |
| Project config | `factory.toml` |
| Standards and specifications | `CONTRIBUTING.md`, `docs/design/` |
| Oracles | `scripts/factory-verify.sh`, `pnpm security`, mutation, Playwright |
| Principles | [principles.md](principles.md) |
| Decisions | [adr/](adr/) |
