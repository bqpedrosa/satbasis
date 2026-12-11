# ADR-0030: The narrower worker widths are measured by narrowing

- Status: Accepted
- Date: 2026-12-11
- Issues: #548
- Supersedes: ADR-0025's measurement clause as scoped to the narrower widths —
  the sentence recording that the bound rests on five separate full-suite runs
  at the declared bound (6 on a 12-core host) in
  `apps/web/playwright/evidence/543-suite-bound.md` — only insofar as it left
  the widths a smaller host resolves to (2 on a 4-core host, 1 on a 2-core
  host) unmeasured. The bound's rule, the CI narrowing, the runtime pin and
  the jsdom `Storage` decision in ADR-0025 stand, and no accepted record is
  edited.
- Reads: [ADR-0025](0025-the-suite-bounds-its-workers-and-the-runtime-is-pinned.md),
  `apps/web/playwright/evidence/543-suite-bound.md`,
  `apps/web/playwright/evidence/548-worker-bound-narrower-widths.md`,
  `apps/web/playwright.config.ts`, `apps/web/src/lib/worker-bound.ts`,
  `apps/web/src/lib/worker-bound.test.ts`

## Context

ADR-0025 bounded the suite's workers from the host and measured the bound with
five separate full-suite runs at width 6, the width a 12-core host resolves to.
The widths a 4-core host (2) and a 2-core host (1) resolve to had no such
measurement, so a reader on either host was asked to trust that the suite-level
red the bound exists to prevent stayed absent at a width nobody had run five
times. The host this change ran on reports `availableParallelism() = 12`, and
no host reporting fewer cores was available to it.

## Decision

- **The narrower widths are measured at the widths themselves, reached by
  narrowing.** Five separate full-suite Playwright runs at
  `PLAYWRIGHT_WORKERS=2` and five at `PLAYWRIGHT_WORKERS=1` — the bound a
  4-core and a 2-core host respectively resolve to under ADR-0025's formula —
  each with its own `PLAYWRIGHT_PORT`, `CI` unset so `retries` is 0, every one
  `expected: 125, skipped: 0, unexpected: 0, flaky: 0` with `config.workers`
  equal to the width it ran at. The runs and their numbers are recorded in
  `apps/web/playwright/evidence/548-worker-bound-narrower-widths.md`.
- **The method is stated, not borrowed.** The widths were reached by narrowing
  on a 12-core host through the config's own lever, which clamps a request to
  the bound and never above it. No host reporting fewer than 12 usable cores
  has run the suite, and neither the note nor this record claims one did.
- **The formula is held by a test beside the config.** `resolveWorkerBound`
  in `apps/web/src/lib/worker-bound.ts` is the pure `(parallelism, requested)`
  form of the bound `apps/web/playwright.config.ts` computes, and
  `worker-bound.test.ts` holds it: 12 → 6, 4 → 2, 2 → 1, 1 → 1, a request of
  64 clamped to 6, a request of 2 narrowing to 2, and an absent, zero or
  non-integer request falling back to the bound. Its semantics are ADR-0025's,
  unchanged.
- **The width-6 measurement stands.** `543-suite-bound.md`'s five runs at the
  declared bound on a 12-core host are untouched by this record, as are
  ADR-0025's runtime pin and `Storage` decisions.

## Consequences

- A reader on a 4-core or 2-core host finds five recorded greens at the width
  their host resolves to in
  `apps/web/playwright/evidence/548-worker-bound-narrower-widths.md`, and the
  method — narrowing on a 12-core host — in the same note's opening lines and
  in this record's second bullet, so the claim never exceeds the measurement.
- The measurement is a kept report and not a gate
  (`docs/agents/test-strategy.md` §Rules): nothing fails a change whose runs
  at a narrower width red, and `PASS integration` remains the whole suite once,
  after the stage, at the host bound.
- The bound's arithmetic is decidable without a browser suite:
  `pnpm --filter @zk-sats/web exec vitest run src/lib/worker-bound.test.ts --coverage.enabled=false`
  fails if the formula in `apps/web/src/lib/worker-bound.ts` moves from
  ADR-0025's rule.
