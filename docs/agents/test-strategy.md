# Test strategy

How tests get written here, and which oracle is responsible for what.

## The problem this solves

Tests written from the implementation share the implementation's blind spots. An agent that writes a function and its tests in one pass encodes what the code does, not what the design requires, and both are wrong in the same direction. Line coverage cannot see this: `packages/core` once sat at 97% statement coverage while `mergeImportedEvent` had no assertion on `externalId`, and the ADR-0014 breach shipped green.

So the flow is ordered, and every step has an oracle behind it.

## The flow

1. **Criteria first.** Derive acceptance criteria from the design context — the ADRs and the specification documents — before writing code, using the same context the review is judged against so the two cannot drift. The factory's `gather-context` stage assembles it, most relevant first, ranked against the paths the change names. Write the spec with the `to-spec` skill, whose Testing Decisions section carries the criteria, and let `CONTRIBUTING.md` §8.5 govern what belongs in it. The criteria end up in the pull request description, which is the spec the review reads.
2. **Plan the change.** The factory's `plan` stage names the seam, the slices, the non-goals and the riskiest unknown, after the criteria and before the code, so a wrong approach is visible for the price of a paragraph instead of a diff. It is an execution artifact — shown to the human when attended, written to `$AGENT_DIR/plan.md` when unattended — not a committed document.
3. **Implement, with tests mapped to criteria.** Each criterion names where it is verified, so an unimplemented one is visible rather than implied.
4. **Audit with mutation testing.** `pnpm test:mutation` mutates the code and asks whether any test fails. A surviving mutant is a behaviour nobody asserts. On a pull request the changed-files workflow runs it, and the last gate of the factory's `scripts/factory-verify.sh` runs it too.
5. **Close the loop.** Every survivor becomes either a test or a recorded decision that it is equivalent or unreachable. This is what stops the criteria list from becoming a ceiling: mutation measures past the list.

For a pull request, mutate the changed files rather than the whole package: `pnpm --filter <pkg> exec stryker run stryker.pull-request.config.json --mutate "<changed files>"`. The `mutation-pr-<package>` workflows run exactly that and fail the job when changed code is executed by no test, so the audit is checked rather than remembered — on the draft, before the change leaves draft. The factory's `scripts/factory-verify.sh` runs the same selection and the same command over the working tree as its last gate, so a run meets the rule before the pull request does; [adr/0014](adr/0014-verify-runs-the-changed-files-mutation-check.md) is the decision and its measured cost, and it supersedes [adr/0010](adr/0010-the-loop-runs-no-mutation.md). `pnpm check:mutation-evidence` judges a report against the tree without paying for a run, and it is the command a person runs against their own tree: a changed source with no report, a report written from another tree, and a mutant no test executes all fail there. `scripts/factory-verify.sh` runs the pass, not that command.

## What each oracle can and cannot see

| Oracle | Sees | Blind to |
| --- | --- | --- |
| Mutation (`pnpm test:mutation`) | Behaviour that exists in the code but no test asserts. Empirical, cannot be argued with. | Requirements the code never implemented; behaviour asserted only outside the package; equivalent mutants. |
| Design-context review (Standards axis) | A diff that contradicts an ADR or a specification, including requirements that were never implemented. | Anything the design context does not state. It is judgement, so it is noisier than mutation. |
| Coverage thresholds | Lines and branches no test executes. | Whether anything is asserted. |
| `pnpm check:test-assertions` (part of `pnpm lint`) | Three assertion shapes nobody can argue prove a criterion: an expectation computed from its own subject, a case whose every assertion is a shape check, and a case that asserts nothing. | A title that contradicts its body, an assertion made only about a local fixture, a recomputed call, and whether the assertion names the right criterion — all of those stay with the design-context review. |
| Playwright (`pnpm test:integration`) | User-visible flows. The oracle for `apps/web` rendering; mutation covers `apps/web`'s `hooks/`, `lib/` and every `app/**/_lib/`, so a route's own components are Playwright's and its `_lib` logic is mutation's. | Whether the interface is any good. |
| Chrome DevTools MCP (a real browser) | The running app as the browser runs it: console errors, hydration warnings, failed requests, layout. The oracle for `apps/web` runtime the tests do not assert. | Whether the design intent is right, and non-web packages. It is evidence, not a gate. |
| `pnpm security` (the weekly `security.yml`, [adr/0003](adr/0003-consolidated-pull-request-checks.md)) | Known advisories in the resolved dependency tree, Semgrep rule breaches, and secrets committed anywhere in the history. | An advisory nobody has published yet, a secret never committed, and anything about the diff: it judges the tree, so it cannot tell a regression this change caused from advisories older than it. It is never a `pnpm verify` gate, and `CONTRIBUTING.md` §3.2 says who runs it instead. |

Mutation testing is bounded by the code's own structure: it mutates what exists. No mutation can express a requirement nobody implemented, which is why the design-context review is not a backup for it but the only oracle for that class of defect.

## Rules

- The criteria list is a floor. Behaviour found while implementing is added to it.
- Do not chase 100%. Equivalent mutants are unkillable, and failing on them teaches people to distrust the gate.
- Do not add assertion-free tests to lift coverage.
- All three packages carry `thresholds.break`. A break is a floor the suite already holds, so it trails the measurement rather than leading it. Raise one when its score improves; never lower one to land a change. The floor is the number the package's `stryker.config.json` needs; the score it trails is the run that set it, not prose.
- `apps/web` runs with `ignoreStatic`, so its score counts runtime mutants only: each of its static mutants forces a whole-suite reload, and together they cost most of the run's wall time. A score taken with `ignoreStatic` is not comparable with one taken without, so read the flag from the config before comparing packages. `apps/web` mutates `src/hooks/`, `src/lib/` and `src/app/**/_lib/` — the pure logic and hooks, wherever a route keeps them — and not a route's components, which are Playwright's. Two copies of that scope are pinned against each other: `scripts/lib/mutation-packages.json` and the `mutation-pr-*.yml` include patterns, which `scripts/mutation-evidence.test.mjs` fails on when they drift. Each package's `stryker.config.json` carries the same scope unpinned, so a change to it is a change to state in the pull request.
- If the mutation score collapses, suspect the runner before the tests. All three packages pin `vitest` to 4.1.11, because `@stryker-mutator/vitest-runner` 10 cannot activate runtime mutants under vitest 5: it reports them `Survived` while the suite still kills them. `.github/scripts/check-mutation-controls.mjs` now fails a report that executes runtime mutants and kills none, so the pin cannot be dropped silently.
- **Validate a web change in a browser.** A change to `apps/web/**` that alters what renders, fetches or persists is checked in the running app — console, network, layout — not only in tests. The browser is the oracle for runtime the tests do not assert; it produces evidence, never a gate, and a defect it finds becomes a Playwright assertion.
- **Mutate the changed files, never the whole package, in the loop.** The per-change Stryker run belongs to the `mutation-pr-<package>` workflow and to the factory's `scripts/factory-verify.sh`, over the files the change touches: a whole-package run costs most of an hour, a changed-files run about two minutes, and that difference is what makes the gate affordable ([adr/0014](adr/0014-verify-runs-the-changed-files-mutation-check.md)). The weekly pass owns the whole package.
