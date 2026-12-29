# ADR-0061: A demo seed that has not settled in four seconds says so

- Status: Accepted
- Date: 2026-11-19
- Issues: #396
- Reads: ADR-0017 (demo data lives in core fixtures, and MSW mocks only the
  network boundaries that survive; nothing in `apps/web/src` switches a
  behaviour for a test)

## Context

#391 gave `apps/web/src/components/local-store-provider.tsx` a rejection path,
and its criterion was scoped to a seed that *rejects*. The two ways a demo seed
fails are not the same shape: a storage quota failure rejects, but a Dexie
`open()` that never settles neither resolves nor rejects.

The demo effect gates the whole app on that promise. It renders `null` while
`state === "starting"`, and only the seed's own `then`/`catch` moves the state
off it, so a seed that never settles leaves the state `"starting"` for as long
as the tab is open: a blank page with no state named, and a browser suite that
reports `element(s) not found` after its default timeout.

## Decision

**A demo seed that has not settled four seconds after the effect starts renders
a state that says so; a seed that settles later clears it.**

- **The wait is 4 000 ms**, set under Playwright's 5 000 ms default expectation
  timeout — `apps/web/playwright.config.ts` declares no `expect.timeout` — so
  that the browser case is proved at that default with no custom timeout per
  assertion. It is long enough for the demo fixtures on a cold store and short
  enough to be seen inside the default assertion window.
- **The state says "not loaded yet", never "failed"**. Its copy is its own key,
  `Errors.demoSeedStalled`, and it names no failure, says nothing was lost and
  gives no reload instruction, so it cannot be mistaken for
  `Errors.demoSeedFailed` ("did not load … reload") or for
  `Errors.mockWorkerStart`. `StateAlert` is the one element both states share,
  with `role="alert"`, and this state's own `data-testid` is
  `demo-seed-stalled`.
- **It is reachable only where `demo` is true.** `apps/web/src/app/layout.tsx`
  feeds the provider `env.NEXT_PUBLIC_API_MOCKING === "enabled"`, so a
  production build starts `"ready"`, schedules no wait and can never reach the
  state. No test-only switch, flag or stub exists for it in `apps/web/src`; the
  browser case induces the hang from the page instead.
- **It renders in place of the children, not beside them.** A "not yet" shown
  over an app whose demo data has not landed would invite work on records that
  are not there; the sibling failed state renders the alert alone for the same
  reason.
- **A later settle clears it.** The existing `then` still sets `"ready"`, so the
  alert disappears the moment the seed lands, and both the `then`/`catch` and
  the effect's cleanup clear the pending timer, so nothing writes the state once
  the provider has settled, unmounted or stopped seeding.

## Consequences

- **The provider carries the wait and the state.**
  `apps/web/src/components/local-store-provider.tsx` gains the `stalled` member
  of `LocalStoreState`, the module-scope `DEMO_SEED_STALL_MS = 4_000`, a timer
  started beside `seedDemoFixtures({ demo })` whose callback writes `"stalled"`
  only while the effect is mounted, and `clearTimeout` in the `then`, the
  `catch` and the cleanup. The `failed` and `stalled` branches render through
  one lookup over a `STATE_ALERTS` table rather than two copies of the same
  eight lines, and `"starting" → null` is unchanged.
- **The copy is a message catalogue entry.**
  `apps/web/messages/en.json` `Errors.demoSeedStalled` reads "The demo data has
  not loaded yet. This page will update as soon as it is ready." and reaches the
  component through `next-intl`; no string is hardcoded in the component.
- **The unit cases that hold it**, in
  `apps/web/src/components/local-store-provider.test.tsx`, all driving the wait
  with fake timers so no case pays the four seconds:
  "says the demo data is not loaded yet when the seed has not settled after the
  wait" (no alert at 3 999 ms, exactly one `role="alert"` with
  `data-testid="demo-seed-stalled"` and the catalogue copy at 4 000 ms, and no
  children), "shows the app and never the stalled state when the seed settles
  before the wait" (the children at a settle inside the wait, and still no alert
  after the wait is advanced past), "replaces the stalled state with the app
  when a late seed settles", "clears the pending wait when the provider unmounts
  before the seed settles" (one pending fake timer before the unmount, none
  after it, and no alert once the wait is advanced past), and "never reaches the
  stalled state outside demo mode" (the children rendered before any timer is
  advanced, and still no alert after the wait is).
- **The browser case that proves it**, in `apps/web/playwright/mock.spec.ts`:
  "says the demo data is not loaded yet instead of rendering nothing", in a
  describe block that pins `retries` to 0 so the CI configuration's two retries
  do not stand in for the proof. It induces the hang from the page — an init
  script that replaces `IDBFactory.prototype.open` with a request that never
  fires — and asserts the stalled test id and its copy inside Playwright's
  built-in 5 000 ms expectation timeout (`apps/web/playwright.config.ts`
  declares no `expect.timeout`), with the `Home` link absent. On the tree before
  this change — the provider at commit `0ea8887` — the same case fails with
  `Timeout: 5000ms` and `Error: element(s) not found`, because that provider
  returns `null` while `state === "starting"` and never writes the test id. A
  reader reproduces it by checking the parent's provider, message catalogue and
  unit file out over the working tree with
  `git checkout 0ea8887 -- apps/web/src/components/local-store-provider.tsx apps/web/messages/en.json apps/web/src/components/local-store-provider.test.tsx`,
  running `pnpm --filter @zk-sats/web exec playwright test mock.spec.ts --grep "never settles"`,
  and restoring them with `git checkout HEAD --`.
- **The commands a fresh checkout carries.**
  `pnpm --filter @zk-sats/web test:unit` runs the unit cases,
  `pnpm --filter @zk-sats/web test:integration` runs the browser case, and
  `pnpm verify` runs lint, typecheck and the unit suite over the whole tree.
- **What it accepts is named.** A genuinely slow but working seed — a cold
  Dexie open on a slow disk — shows "not loaded yet" for a moment before the app
  appears. That is why the copy claims nothing about failure and offers no
  recovery: the recovery is the seed landing, and the state is transient by
  construction.
- **What it does not cover.** `MockProvider` in
  `apps/web/src/components/mock-provider.tsx` gates its children on the mock
  worker's own promise with the same `starting → null` shape, so a worker that
  never starts still leaves a blank page. That is a second wait with its own
  copy and test id, tracked as #435 rather than decided here.
- **No schema version, stored shape, route, backup member or flag changes.**
  The wait lives and dies inside one effect; nothing is persisted, and
  `apps/web/src/lib/db` is untouched.
