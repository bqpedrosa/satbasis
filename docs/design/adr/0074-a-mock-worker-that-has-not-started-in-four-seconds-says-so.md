# ADR-0074: A mock worker that has not started in four seconds says so

- Status: Accepted
- Date: 2026-11-25
- Issues: #435
- Answers: ADR-0061 (its §Consequences hands a mock worker that never starts
  forward as #435)
- Reads: ADR-0017 (demo data lives in core fixtures, and MSW mocks only the
  network boundaries that survive; nothing in `apps/web/src` switches a
  behaviour for a test)

## Context

`apps/web/src/components/mock-provider.tsx` gates the whole mocked app on the
mock service worker's own promise, with the `starting → null` shape ADR-0061
found one element further in. `startWorker()` catches a rejected
`startMockWorker()`, so a worker that *refuses* reaches `Errors.mockWorkerStart`
and `data-testid="mock-start-error"`.

A `startMockWorker()` that never settles — a `navigator.serviceWorker.register`
that never answers, a worker script that never activates — neither resolves nor
rejects. `state` then stays `"starting"` for as long as the tab is open, the
provider returns `null`, and the mocked app is a blank page with no state named.

## Decision

**A mock worker that has not started four seconds after the effect starts
renders a state that says so; a worker that starts later clears it.**

- **The wait is 4 000 ms**, ADR-0061's value and for its reason: it is set under
  Playwright's 5 000 ms default expectation timeout —
  `apps/web/playwright.config.ts` declares no `expect.timeout` — so the browser
  case is proved at that default with no custom timeout per assertion, while
  still being long enough for a cold first registration.
- **The state says "not started yet", never "failed"**. Its copy is its own key,
  `Errors.mockWorkerStalled`, and it names no failure, says nothing was lost and
  gives no reload instruction, so it cannot be mistaken for
  `Errors.mockWorkerStart` ("did not start … reload"),
  `Errors.demoSeedFailed` ("did not load … reload") or `Errors.demoSeedStalled`
  ("has not loaded yet … this page will update"). `StateAlert` is the one
  element every state shares, with `role="alert"`, and this state's own
  `data-testid` is `mock-worker-stalled`.
- **It is reachable only where `enabled` is true.** `apps/web/src/app/layout.tsx`
  feeds the provider `env.NEXT_PUBLIC_API_MOCKING === "enabled"`, so a production
  build starts `"ready"`, schedules no wait and can never reach the state. No
  test-only switch, flag or stub exists for it in `apps/web/src`; the browser
  case induces the hang from the page instead.
- **It renders in place of the children, not beside them.** A "not yet" shown
  over an app whose worker has not started would invite work the worker cannot
  answer; the sibling failed state renders the alert alone for the same reason.
- **A later start clears it.** The existing `then` still sets `"ready"`, so the
  alert disappears the moment the worker starts, and both the `then` and the
  effect's cleanup clear the pending timer, so nothing writes the state once the
  provider has settled, unmounted or stopped being enabled.

## Consequences

- **The provider carries the wait and the state.**
  `apps/web/src/components/mock-provider.tsx` gains the `stalled` member of
  `WorkerState`, the module-scope `MOCK_WORKER_STALL_MS = 4_000`, a timer started
  beside `startWorker()` whose callback writes `"stalled"` only while the effect
  is mounted, and `clearTimeout` in the `then` and in the cleanup. The stalled
  branch is its own literal return rather than ADR-0061's `STATE_ALERTS` lookup:
  that table and its single `failed || stalled` branch are a block the local
  store already writes, and a second copy is what `pnpm check:duplication`
  refuses. `"starting" → null` and the `failed` branch are unchanged.
- **The copy is a message catalogue entry.** `apps/web/messages/en.json`
  `Errors.mockWorkerStalled` reads "The mock service worker is still starting.
  The app loads once the worker is ready." and reaches the component through
  `next-intl`; no string is hardcoded in the component. It is the only copy this
  state ships, and it shares no claim with the three keys above.
- **The unit cases that hold it**, in
  `apps/web/src/components/mock-provider.test.tsx`, all driving the wait with
  fake timers so no case pays the four seconds: "says the mock worker has not
  started yet when it has not started after the wait" (no alert at 3 999 ms,
  exactly one `role="alert"` with `data-testid="mock-worker-stalled"` and the
  catalogue copy at 4 000 ms, and no children), "shows the app and never the
  stalled state when the worker starts before the wait" (the children at a start
  inside the wait, and still no alert after the wait is advanced past), "replaces
  the stalled state with the app when a late worker starts", "clears the pending
  wait when the provider unmounts before the worker starts" (one pending fake
  timer before the unmount, none after it, and no alert once the wait is advanced
  past), and "never reaches the stalled state when mocking is disabled" (the
  children rendered before any timer is advanced, no `startMockWorker` call, and
  still no alert after the wait is).
- **The browser case that proves it**, in `apps/web/playwright/mock.spec.ts`:
  "says the mock worker has not started yet instead of rendering nothing", in a
  describe block that pins `retries` to 0 so the CI configuration's two retries
  do not stand in for the proof. It induces the hang from the page — an init
  script that replaces `ServiceWorkerContainer.prototype.register` with a promise
  that never settles — and asserts the stalled test id and its copy inside
  Playwright's built-in 5 000 ms expectation timeout
  (`apps/web/playwright.config.ts` declares no `expect.timeout`), with the `Home`
  link absent. On the tree before this change — the provider at commit
  `a947c1f` — the same case fails with `Timeout: 5000ms` and
  `Error: element(s) not found`, because that provider returns `null` while
  `state === "starting"` and never writes the test id. A reader reproduces it by
  `git checkout a947c1f -- apps/web/src/components/mock-provider.tsx`, running
  `pnpm --filter @zk-sats/web exec playwright test mock.spec.ts --grep "never starts"`,
  and restoring it with `git checkout HEAD -- apps/web/src/components/mock-provider.tsx`.
- **The commands a fresh checkout carries.**
  `pnpm --filter @zk-sats/web test:unit` runs the unit cases,
  `pnpm --filter @zk-sats/web test:integration` runs the browser case, and
  `pnpm verify` runs lint, typecheck, the unit suite and the build over the whole
  tree.
- **What it accepts is named.** A genuinely slow but working worker — a cold
  first registration on a slow disk — shows "not started yet" for a moment before
  the app appears. That is why the copy claims nothing about failure and offers no
  recovery: the recovery is the worker starting, and the state is transient by
  construction.
- **ADR-0061 is applied, not amended.** The log is append-only, so this record
  states the wait, the claim, the reachability, the placement and the copy for
  the worker gate, and ADR-0061's own decision, evidence and bytes stand.
- **No schema version, stored shape, route, backup member or flag changes.**
  The wait lives and dies inside one effect; nothing is persisted, and
  `apps/web/src/lib/db` is untouched.
