# Principles

Short rules that shape a decision. When one applies, the agent names it and the choice it changed — the same habit the Standards axis has of citing a section or an `ADR-NNNN` per finding. An ADR records a decision made once; a principle is a rule reused every time it applies.

They are **cited, not enforced**. The review does not gate on them. Each carries a **Trigger** (when it applies) and the choice it changes. A principle not cited across several delivered changes is deleted — this is a working set, not a standard. The list is seeded and grown by the `session-retro` procedure.

## Validate a web change in a browser, not only in tests

**Trigger:** the change touches `apps/web/**` and alters what renders, fetches or persists client-side.

**Changes:** the implementer runs the app and reads the console and the network, rather than inferring the browser's behaviour from the tests. The browser is the oracle for runtime the tests do not assert — hydration, failed requests, layout, a control that renders off-screen. When it finds a defect, the fix adds a Playwright assertion, so the next regression is caught automatically.

**Not:** a change with no browser surface (a `packages/core` or `apps/api` change), a test-only or type-only change, or a behaviour a Playwright scenario already asserts. It produces evidence, never a gate. See [test-strategy.md](test-strategy.md).

## Mutate the changed files once, at the end of an iteration

**Trigger:** the implementer verifies a change to a mutated package.

**Changes:** one Stryker run over the changed files — `stryker run stryker.pull-request.config.json --mutate "<changed files>"` — after the criteria are implemented. Never a whole-package `test:mutation` inside the loop: a full run costs fifteen to forty minutes and the per-change signal is the one that decides the change. The weekly pass owns the whole package.

**Not:** a change whose subject is the mutation stack itself; there a full run is the work. See [test-strategy.md](test-strategy.md).

## State the criterion before the test, and the seam before the slices

**Trigger:** any change that adds behaviour.

**Changes:** each acceptance criterion is written from the design context before its test, and each names where it is verified. The plan names the interface the change extends before the first slice. Expected values come from the design, never recomputed the way the implementation computes them.

**Not:** a pure mechanical change with no design surface. See `CONTRIBUTING.md` §8.5 and [test-strategy.md](test-strategy.md).
