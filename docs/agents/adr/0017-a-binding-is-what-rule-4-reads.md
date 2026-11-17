# A binding is what rule 4 reads

Date: 2026-11-17

`815bd74` added rule 4 to `scripts/check-test-assertions.mjs` — an equality
expectation whose actual is a bare identifier the case body binds to a literal
cannot fail — with a guard sentence the code did not keep ("A name declared more
than once in the body, under any keyword, is skipped rather than guessed"). #393
reported the gap: `declarationsOf` counted only `const|let|var <name>`, so a
parameter or a destructuring binder was invisible and `const flag = false;`
beside `const check = ({ flag }: { flag: boolean }) => { … }` was reported at the
`expect` line although `check({ flag: true })` makes that assertion false. #394
reported the contradiction the same change left in prose: `CONTRIBUTING.md` §8.4
and §9.1, `docs/agents/test-strategy.md`'s `pnpm check:test-assertions` row and
the check's own header each said an assertion about a local fixture stays with
the review, while rule 4 refuses `const shortfallSats = 0;
expect(shortfallSats).toBe(0)`.

## Decision

**A binding is what rule 4 reads, and the case body binds a name three ways: a
declaration, a destructuring pattern, or a parameter list.** `declarationsOf`
counts `const|let|var <name>`, a `{ … }` or `[ … ]` pattern a declaration
destructures, and a parameter list of an arrow, a `function`, a method
shorthand or a `catch` clause. A `catch` clause's parenthesised slot binds the
error the way a parameter does, so it counts like the other three. A call's
argument list is none of the three, so `expect(ok)` does not
make `const ok = true; expect(ok).toBe(true)` pass: the `FLAGGED` table is the
pin, and its `const status = "active"; expect(status).toEqual("active")` entry is
the case a detector that counted call arguments stops firing on first.

The skip widens on purpose. Counting a parameter, a `catch` binding or a
destructuring pattern can only turn a count of one into a count of more than
one, so the rule under-fires on a name a caller rebinds and never mis-fires on
one it does not — the direction the check's header already chose ("the rule
under-fires rather than guess"). A type annotation that mentions the name
widens the skip for the same reason.

**The standard names the boundary rather than withdrawing the sentence.** §8.4's
Assertions bullet now says what rule 4 refuses — a `const` declarator in the case
body initialised to the asserted literal, unless the body binds the same name
again — and keeps as the review's an assertion about a fixture's property, which
is what #256's two premises are: `expect(claimed.pairingStatus).toBe("pending")`
has a property path for its actual, and `expect(group.outflowEventIds)` asserts a
containment rather than an equality, so neither is refused and the premise stays
load-bearing. §9.1, `docs/agents/test-strategy.md`'s row and the check's header
state the same boundary, because `docs/agents/README.md` gives one fact one home.

## What still stands

- A describe- or file-scope binding is not reached: rule 4 reads the case body
  only. Resolving a wider name needs shadowing awareness a line cannot do
  soundly, and the file-wide sweep recorded in the header found nothing such a
  rule would have caught.
- `let` and `var` are never rule 4's binding. The guard counts them so a
  reassigned initialiser is skipped, and `bindsLiteral` requires `const`.
- The measurement the header records stands: rule 4 fired zero times over the
  files the check selected on `412975a`, and counting a binder can only remove a
  firing. `node scripts/check-test-assertions.mjs` is the command that decides
  whether it still does: it sweeps `apps` and `packages`, prints one
  `assertions: checked <n> test file(s), no violations` line, and exits 0 on
  this tree.
- The shapes the header withdrew stay withdrawn: title polarity, a recomputed
  call, a delegated assertion, a literal bound through a call, and a literal read
  off an object property.

## Consequences

- `scripts/check-test-assertions.mjs` counts every binder of the name, and
  `scripts/check-test-assertions.test.mjs` pins each one as an `ACCEPTED` case:
  #393's repro behind a destructured parameter (`a name a parameter binds
  again`), a plain arrow parameter (`a name a plain parameter binds again`), a
  `function`'s parameter list (`a name a function parameter binds again`), a
  method shorthand's (`a name a method parameter binds again`), a `catch`
  clause's (`a name a catch clause binds again`) and a nested destructuring (`a
  name a destructuring pattern binds again`).
  `pnpm test:scripts` and `pnpm check:test-assertions`, both under `pnpm lint`,
  run them.
- The six cases are the regression, and the command a fresh checkout carries is
  `git show b44b772:scripts/check-test-assertions.mjs` over the body the case
  holds: that script reports `literal-expectation` and exits 1, where the tree's
  script exits 0 and prints no violation.
- `CONTRIBUTING.md` §8.4 and §9.1, `docs/agents/test-strategy.md` and the
  check's header state one boundary, so a review reading any of them reads the
  rule the check applies.
- Reversal: if a review finds the widened skip hiding a shape a run wanted
  caught, the next attempt is a parser that resolves bindings by scope, which is
  the alternative rejected here for its cost and for the false positives it
  introduces; a check that cannot start is a gate people learn to skip
  ([0011](0011-an-oracle-runs-or-is-withdrawn.md)).
