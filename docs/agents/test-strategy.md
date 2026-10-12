# Test strategy

How tests get written here, and which oracle is responsible for what.

## The problem this solves

Tests written from the implementation share the implementation's blind spots. An agent that writes a function and its tests in one pass encodes what the code does, not what the design requires, and both are wrong in the same direction. Line coverage cannot see this: `packages/core` once sat at 97% statement coverage while `mergeImportedEvent` had no assertion on `externalId`, and the ADR-0014 breach shipped green.

So the flow is ordered, and every step has an oracle behind it.

## The flow

1. **Criteria first.** Derive acceptance criteria from the design context — the ADRs and the specification documents — before writing code, using the same context the review is judged against so the two cannot drift. `node .github/scripts/select-design-context.mjs .` prints it, most relevant first; pipe the paths you expect to touch into it on stdin to rank them. Write the spec with the `to-spec` skill, whose Testing Decisions section carries the criteria, and let `CONTRIBUTING.md` §8.5 govern what belongs in it. The criteria end up in the pull request description, which is the spec the review reads.
2. **Implement, with tests mapped to criteria.** Each criterion names where it is verified, so an unimplemented one is visible rather than implied.
3. **Audit with mutation testing.** `pnpm test:mutation` mutates the code and asks whether any test fails. A surviving mutant is a behaviour nobody asserts.
4. **Close the loop.** Every survivor becomes either a test or a recorded decision that it is equivalent or unreachable. This is what stops the criteria list from becoming a ceiling: mutation measures past the list.

For a pull request, mutate the changed files rather than the whole package.

## What each oracle can and cannot see

| Oracle | Sees | Blind to |
| --- | --- | --- |
| Mutation (`pnpm test:mutation`) | Behaviour that exists in the code but no test asserts. Empirical, cannot be argued with. | Requirements the code never implemented; behaviour asserted only outside the package; equivalent mutants. |
| Design-context review (Standards axis) | A diff that contradicts an ADR or a specification, including requirements that were never implemented. | Anything the design context does not state. It is judgement, so it is noisier than mutation. |
| Coverage thresholds | Lines and branches no test executes. | Whether anything is asserted. |
| Playwright (`pnpm test:integration`) | User-visible flows. The oracle for `apps/web` rendering; mutation covers `apps/web` hooks and `lib/` only. | Whether the interface is any good. |

Mutation testing is bounded by the code's own structure: it mutates what exists. No mutation can express a requirement nobody implemented, which is why the design-context review is not a backup for it but the only oracle for that class of defect.

## Rules

- The criteria list is a floor. Behaviour found while implementing is added to it.
- Do not chase 100%. Equivalent mutants are unkillable, and failing on them teaches people to distrust the gate.
- Do not add assertion-free tests to lift coverage.
- `packages/core/stryker.config.json` carries `thresholds.break`. Raise it when the score improves; never lower it to land a change. `apps/api` and `apps/web` gate on mutation coverage (a changed line no test executes fails) rather than on a score; give each a `break` once its suite can hold a floor.
- If the mutation score collapses, suspect the runner before the tests. `.github/scripts/check-mutation-controls.mjs` exists because a vitest major bump once made every runtime mutant report `Survived` while the suite still killed them.
