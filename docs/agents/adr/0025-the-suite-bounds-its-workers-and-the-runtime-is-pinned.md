# ADR-0025: The suite bounds its workers and the runtime is pinned

- Status: Accepted
- Date: 2026-12-08
- Issues: #543
- Reads: `apps/web/playwright.config.ts`, `apps/web/vitest.setup.ts`,
  `apps/web/src/lib/preferences-store.test.ts`, `apps/web/playwright/evidence/543-suite-bound.md`,
  `package.json`, `.nvmrc`, `.github/actions/setup/action.yml`

The full browser suite reds a different case per run on this host. Five draws of
one tree gave three greens and two reds, the two red draws naming three
different cases, and each named case then passed 5/5 alone: the reds are
suite-level, not a case's. The same window found the unit suite depends on the
Node version nothing recorded —
on Node 26 every `|unit-dom|` suite fails at collection, because `window.localStorage`
resolves to the runtime's own global, which answers `undefined` unless
`--localstorage-file` is passed — so a newer host reads a base-commit red as the
change's own. Three decisions follow, one per observation.

## The suite bounds its workers, and a sitting may narrow the bound

`apps/web/playwright.config.ts` declares `workers` from the host rather than
leaving Playwright to pick: `cpuBound = max(1, floor(availableParallelism() / 2))`,
and `PLAYWRIGHT_WORKERS` narrows it — `min(requested, cpuBound)` for a positive
integer, `cpuBound` otherwise — so a request can never widen the bound. `CI` keeps
its single worker, which is a narrowing. `retries` (`process.env.CI ? 2 : 0`) and
every expectation's timeout are untouched, because a green the change claims must
not rest on a retry.

The rule is dark-factory ADR-0130's: a sitting may narrow the pool it takes from
the machine and never widen it. The measurement the bound rests on is
`apps/web/playwright/evidence/543-suite-bound.md`: five separate full-suite runs
at the declared bound (6 on a 12-core host), each its own `PLAYWRIGHT_PORT` so
`reuseExistingServer` cannot hand a run the previous run's server, every one
`expected: 119, skipped: 0, unexpected: 0, flaky: 0`. Five is the sample that
produced the reds; a smaller one could not tell the bound from a lucky draw.

## The runtime is recorded once and read from every site

`.nvmrc` is the record the gates are verified on (`24`) and `engines.node` in the
root `package.json` mirrors it, so a host running a newer Node reads a warning
that is that host's mismatch rather than a red change. `.github/actions/setup`
installs `node-version-file: .nvmrc` and takes no version input, so no workflow
can hold a second literal, and one guard step beside the install fails when
`.nvmrc` and `engines.node` disagree — which is what makes a bump that moves one
and not the other impossible from the tree alone.

`engine-strict` is not set and no rc file is added. The pin records what the gates
run on; refusing an install on a newer host would turn the mismatch into a wall
and take away the host the pin exists to make legible. `@types/node` stays at
`26`, because the types package is not the runtime.

## The jsdom project supplies the `Storage` its suites read

`apps/web/vitest.setup.ts` installs one `MemoryStorage` on `globalThis` and
`window` before any `|unit-dom|` suite loads: per worker, in process memory, no
file, so no two workers share a `--localstorage-file` and the
`Error: database is locked` that attempt produced cannot occur. `globalThis.Storage`
is that class too, because `apps/web/src/lib/backup/restore.test.ts` makes a write
fail by spying `Storage.prototype.setItem`; a plain object store would leave the
spy nothing to intercept and silently drop the `Errors.storageWrite` path. The
setup reads nothing from the runtime's own `localStorage` — Node 26 defines that
as a configurable accessor returning `undefined`, Node 24 does not define it at
all — so both hosts run the same suites.

The unit case that holds it is `apps/web/src/lib/preferences-store.test.ts`'s
"reads the Storage installed by the setup, and a key never written reads null":
it writes through `window.localStorage`, re-imports the module so nothing cached
answers, asserts the fresh read carries the value, asserts a key never written
reads `null`, asserts `globalThis.localStorage` is `window.localStorage`, and
asserts `window.Storage.name` is `MemoryStorage` — the one assertion a runtime
whose jsdom already supplies a working `localStorage` cannot satisfy, which is
why the case registers the setup's removal rather than the environment's.

## What this is not

No module under `apps/web/src` or `packages/*/src` changes a behaviour for a
test: the diff is test configuration, test setup, the runtime pin, the evidence
note and this record, and the one file that lands under `apps/web/src` is a test.
No retry, expectation timeout or `expect.timeout` is raised, no dependency
changes, and no new `pnpm lint` gate is added — the pin's guard is one step of a
composite action that already runs. The two Activity text-edit cases are not
repaired here: `8e43aa6` (#482) repaired them with `waitForFocusFrame`, and
`482-activity-keyboard-edit.md` and `482-activity-pointer-edit.md` carry their
cause and their runs.

## Consequences

- The bound is a number in `apps/web/playwright.config.ts` and in the reports the
  gate writes; a reader comparing a run to the config finds the same figure. A
  narrower width for one run is `PLAYWRIGHT_WORKERS=<n>` and never a wider one.
- The measurement in `apps/web/playwright/evidence/543-suite-bound.md` is a kept
  report and not a gate (`docs/agents/test-strategy.md` §Rules): nothing fails a
  change whose full runs red. `PASS integration` is the whole suite once, after
  the stage, at this record's bound and not at `CI`'s one worker:
  `scripts/factory-verify.sh` sets `PLAYWRIGHT_PORT` and exports no `CI`, so the
  gate's `workers` resolves to `workerBound` — 6 on the 12-core host the note
  measured — and its `retries` to 0. Only a caller that exports `CI` runs the
  suite at 1, and that run is not this gate's.
- A bump of the runtime touches `.nvmrc` and `engines.node` together or the setup
  action's guard fails before `pnpm install`, in every workflow that uses it.
- The jsdom suites run identically on Node 24 and Node 26. The reproduction —
  `PATH=/opt/homebrew/opt/node@26/bin:$PATH pnpm --filter @zk-sats/web exec vitest
  run src/lib/preferences-store.test.ts --coverage.enabled=false` — was run on
  2026-12-08 on both sides of this setup: against `86ec7a5`'s `apps/web/vitest.setup.ts`
  it printed `Test Files 1 failed (1)` and `Tests no tests`, because
  `TypeError: Cannot read properties of undefined (reading 'getItem')` stops the
  suite at collection; against this tree it printed `Test Files 1 passed (1)` and
  `Tests 9 passed (9)`. The same command under the pinned `24` also printed
  `9 passed (9)`. It is evidence rather than a gate, because the pin is `24`.
