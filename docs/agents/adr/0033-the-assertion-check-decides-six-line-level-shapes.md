# ADR-0033: The assertion check decides six line-level shapes

- Status: Accepted
- Date: 2026-12-30
- Reads: `scripts/check-test-assertions.mjs`,
  `scripts/check-test-assertions.test.mjs`, `CONTRIBUTING.md` §8.4,
  [ADR-0017](0017-a-binding-is-what-rule-4-reads.md)

`CONTRIBUTING.md` §8.4 requires a test to assert something that can fail and
leaves what a line cannot decide to review. `scripts/check-test-assertions.mjs`
is the `pnpm lint` gate for the shapes a line can decide: six rules whose
decisions and deliberate under-fires were recorded only in its header until
#10. Rule 4's binding, its measurement and its withdrawn shapes are ADR-0017's;
this record keeps the rest.

## Decision

**The check refuses six shapes, each a decision rather than a heuristic:**

1. **Self-comparing expectation.** The expected expression is the subject, or a
   conditional whose branch is the subject; the expectation is read off the
   actual and cannot fail. A subject whose value is read (identifier, property
   path, index) is the actual's own value and is refused; a recomputed call
   (`expect(f(a)).toBe(f(a))`) stays allowed as a determinism claim, a negated
   self-comparison fails every run and is left to the suite, and a subject that
   also appears in the expectation (`expect(ids).toEqual([ids[0], …])`) stays
   allowed.
2. **Trivial-only case.** Every assertion in the case is a shape check
   (`toBeDefined`, `toBeUndefined`, `toBeTruthy`, `toBeFalsy`, `toBeTypeOf`):
   it says what a value is, not what it means.
3. **Assertion-free case.** The case asserts nothing; a method merely named like
   a matcher does not count as an assertion.
4. **Literal expectation.** An equality matcher compares a literal with itself
   or with a bare identifier the case body binds to that same literal (a
   `const`, optionally annotated or `as`-cast, with repeated binders skipped and
   `let`/`var` excluded). ADR-0017 owns what counts as a binding; the rule
   under-fires on call-bound and property-path shapes, describe/file-scope
   bindings, literal text that differs only in spelling, and a literal on the
   expectation's subject side, and leaves those to review.
5. **Assertion ceiling at or above the test timeout.** In a `.spec.` file an
   assertion whose numeric `timeout` option is greater than or equal to the
   effective test timeout can never elapse; equality is refused because the
   test's own timeout fires no later. The effective timeout is the largest
   `test.setTimeout` in the file, else the nearest `playwright.config`'s
   top-level numeric `timeout`, else Playwright's `30_000`; `webServer.timeout`
   and `expect.timeout` are nested and not the test timeout. It does not read
   `.test.` files (Vitest's budget), `test.describe.configure({ timeout })`,
   `test.slow()` or project-level timeouts, and it judges helper assertions too.
6. **Absence claim after a navigation.** When the case body navigates
   (`page.goto`, `page.reload`, `page.goBack`, `page.goForward` or the two
   `settle.ts` helpers) and every assertion after the last navigation is
   `toHaveCount(0)` or `not.toBeVisible` (direct or `expect.poll`), a loading
   state satisfies the claim. It reports the case once and does not flag a case
   with no assertion after navigating (rule 3) or one that acts after navigating,
   because an action waits for actionable content. It does not read a navigation
   issued by a click or a helper other than the two settle helpers, leaves
   `toBeHidden` and `not.toBeAttached` out of the absence set, and leaves the
   navigation rule itself to `scripts/check-navigations.mjs` and design
   ADR-0076.

**The check deliberately does not read a delegated assertion.** A case calling
something named for asserting hands its claim to §8.4's helper rule; a
line-level check cannot read the helper body, so the name is its evidence.

**Two considered rules stay withdrawn.** A title-polarity rule was rejected
because English titles name scenarios and negation is not assertion polarity; it
would fire on many legitimate negated titles to catch one, which a reviewer
reads instead. A rule against an assertion about a local fixture's property or
contained value was rejected because those premises are load-bearing; rule 4
refuses only the bare identifier bound to a literal (ADR-0017).

`scripts/check-test-assertions.test.mjs` pins each flagged and accepted shape;
`pnpm lint` runs it. There is no inline suppression: §4.10 leaves nowhere in
application source to put one, so a shape a line cannot defend is refused and a
judgement call stays with review. Widening a rule takes a later record.

## Consequences

- `scripts/check-test-assertions.mjs` states these rules in code and its header
  links this record; its test is the regression suite for each shape.
- A shape not listed here is deliberately review's, not a forgotten check.
- ADR-0017 is not edited; its references to what the check's header recorded are
  read with this record, and its decision on rule 4's bindings stands.
