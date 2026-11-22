# #441 — which expectation timed out, and what the case now waits for

`bash scripts/factory-verify.sh` printed on commit `35feb6c`, with a clean tree and
a diff that reached no `apps/web` path:

```text
FAIL apps/web/playwright/mock.spec.ts::says the demo data is not loaded yet instead of rendering nothing
```

One red in seven full-suite runs of one tree. The gate deletes the Playwright
JSON report and the command's stderr instead of printing either when it prints a
signature (#390), so no run recorded which expectation timed out and the ticket
named three candidates: the provider not yet mounted, the `4 000 ms` timer, and
the alert's copy. This note records the answer, the arithmetic behind it, and the
evidence that fixes it, which is a case that reds deterministically rather than a
kept report.

## The state the red run had not reached

The provider's mount, not the timer and not the copy.

`apps/web/playwright/mock.spec.ts`'s `"when the demo seed never settles"` block
stubs `IDBFactory.prototype.open` so a request never callbacks, which leaves the
demo seed unsettled and makes `LocalStoreProvider`'s `DEMO_SEED_STALL_MS = 4_000`
timer the thing that moves it from `starting` to `stalled`
(`apps/web/src/components/local-store-provider.tsx:22`, armed in the demo effect).
While the state is `starting` the provider returns `null`, so `demo-seed-stalled`
does not exist in the document at all.

The case reds with the message `element(s) not found`, which is the distinction
that matters: an alert rendered with the wrong copy would have failed
`toContainText("has not loaded yet")` on an element that exists, and a timer that
had fired would have rendered the alert. An element absent at the `5 000 ms`
deadline is a document whose provider was still `starting`, which is to say the
`4 000 ms` wait had not begun.

The same state has a structural cause rather than a slow machine alone.
`apps/web/src/app/layout.tsx:55` nests `LocalStoreProvider` inside `MockProvider`,
and `apps/web/src/components/mock-provider.tsx` renders `null` while its own state
is `starting` and only leaves it when `startMockWorker()` resolves — a dynamic
import of `@/mocks/browser` plus MSW's `worker.start()`.

`msw` 2.15.0's `start()` (`:3624`) reaches `enable()` through
`await network.enable()` at `:3660`, and `enable()` awaits the registration
before anything mounts. The lines it waits on, in the package
`pnpm-lock.yaml` installs, are `apps/web/node_modules/msw/lib/browser/index.mjs`:
`:1775` inside `getWorkerInstance`

```js
const registration = await navigator.serviceWorker.register(url, options);
```

and `enable()` at `:2316`, which awaits `this.#startWorker()` at `:2327`, the
worker's `activated` state at `:2343`, and the `MOCKING_ENABLED` message at
`:2348`–`:2351` before it returns. A reader who ran `pnpm install
--frozen-lockfile` sees the same lines with

```bash
sed -n '1775p;2316p;2327p;2343p;2348,2351p;3660p' \
  apps/web/node_modules/msw/lib/browser/index.mjs
```

So the demo effect that arms the `4 000 ms` timer does not run until the service
worker is registered and activated, while `page.goto("/")` resolves on the
document's `load` event, well before hydration. The source says why the delay
lands where it does; what the change itself shows is the measurement below.

That is the coupling the ticket names, in two terms:

- **pre-fix**, the expectation window is `goto → goto + 5 000` and the alert lands
  at `goto + G + 4 000`, where `G` is the document's own first-load gap: the
  bundle, hydration, the dynamic import, registration, activation. The default
  leaves `1 000 ms` of slack, so any `G > 1 000` reds the case.
- **now**, the window opens where `await navigator.serviceWorker.ready` resolves,
  not at `goto`, so `G`'s registration-and-activation part is outside it. The
  alert still lands at `arm + 4 000`, and the arm follows `ready` by the
  handshake, the children's render and the effect, which the case neither
  measures nor asserts: the assertion is `toBeVisible()` under the config's
  default `5 000 ms`, and no `timeout` and no timestamp is added. So the
  arithmetic is why that wait is enough, not something the assertion decides;
  what the case decides is the order the diff shows, and the measurement below
  is what shows the removed gap is the one that reds it.

## Holding the gap from the page

The case holds `G` deliberately instead of trusting the machine to be slow at the
wrong moment. One init script wraps `ServiceWorkerContainer.prototype.register`
and resolves it `2 000 ms` late, delegating to the real method with `this`
preserved - the shape `apps/web/playwright/slow-clear.ts` already uses on
`IDBTransaction.prototype.oncomplete`. MSW awaits that promise, `MockProvider`
awaits MSW, and the demo effect mounts `2 000 ms` after it otherwise would.

Then the case waits for `navigator.serviceWorker.ready` after `page.goto("/")`
and before its first assertion. That promise cannot resolve before the worker is
active, and a worker being active is the precondition for `MockProvider` to
render its children, so the window opens at activation instead of at `goto`:
registration and activation fall outside it, and the handshake, the render and
the arm stay inside.

Both halves are the page's: the induced delay is an init script and the wait is a
page-level observation. Nothing in `apps/web/src` switches a behaviour for a test
(ADR-0017), `DEMO_SEED_STALL_MS` is still `4_000`, ADR-0061 is unedited,
`retries: 0` is still on the block, the three assertions are untouched, no
per-assertion `timeout` was added and `apps/web/playwright.config.ts` still
declares no `expect.timeout`.

`page.clock` was not used: it has to be installed before the document loads to own
the timer, which would put React's scheduler, Next's own timers and
`toBeVisible`'s polling on fake time, and the case would stop proving anything at
real time.

## What the change leaves as it was

Three of the criteria are about lines this change does not touch, so they are
quoted here rather than left to a diff that cannot show them. In
`apps/web/playwright/mock.spec.ts`:

```ts
// :37, inside test.describe("when the demo seed never settles")
test.describe.configure({ retries: 0 });

// :77-:79, the case's three assertions
await expect(alert).toBeVisible();
await expect(alert).toContainText("has not loaded yet");
await expect(page.getByRole("link", { name: "Home" })).toHaveCount(0);
```

The fence drops the file's indentation; this prints the same lines as the file
holds them:

```bash
sed -n '37p;77,79p' apps/web/playwright/mock.spec.ts
```

The change adds the init script at `:53`–`:67` and the wait at `:71`–`:73`,
both inside that block, and moves neither the configure call nor an assertion.
`apps/web/playwright.config.ts` is untouched and declares no `expect.timeout`, so
the `5 000 ms` above is Playwright's default; in that file

```bash
grep -n expect apps/web/playwright.config.ts   # no output, exit 1
```

prints nothing.

## The measurement: 5 of 5 red without the wait, 5 of 5 green with it

```bash
PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test \
  playwright/mock.spec.ts -g "not loaded yet" --repeat-each=5 --reporter=json
```

`CI` unset, so the config's `retries` is 0 and a repetition that fails is
`unexpected` rather than `flaky`.

- With the whole case as it now stands: `expected: 5, unexpected: 0, flaky: 0`.
- With the `await page.evaluate(async () => { await navigator.serviceWorker.ready; })`
  block deleted and the `2 000 ms` hold left in place:
  `expected: 0, unexpected: 5, flaky: 0`, every repetition failing on the first
  assertion with

  ```text
  Error: expect(locator).toBeVisible() failed
  Locator: getByTestId('demo-seed-stalled')
  Expected: visible
  Timeout: 5000ms
  Error: element(s) not found
  ```

  Restore the block afterwards; it is the case's synchronisation, not a probe.

So the held gap is `2 000 ms` plus the rest of the first-load path, comfortably
past the `1 000 ms` the default expectation left, and deleting the one wait is
what reds the case: the regression is now a test that fails rather than a number
in a document, and every future run of the suite re-proves it.

## The ten separate runs

`--repeat-each` would not answer this: a repetition that follows a warm server
never pays the first-load gap, which is why the ticket's own
`--repeat-each=10` over `mock.spec.ts` and `activity.spec.ts` printed
`expected: 170, unexpected: 0` while the suite still red once in seven runs. The
lifecycle measured here is a single run, so each invocation below started and
stopped its own server on 3111 (`apps/web/playwright.config.ts` sets
`reuseExistingServer` to `!process.env.CI`, so a listener already there would be
the warm lifecycle).

```bash
PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test --reporter=json
```

Ten consecutive runs, `CI` unset:

| Run | expected | unexpected | flaky | duration |
| --- | --- | --- | --- | --- |
| 1 | 96 | 0 | 0 | 84 s |
| 2 | 96 | 0 | 0 | 85 s |
| 3 | 96 | 0 | 0 | 87 s |
| 4 | 96 | 0 | 0 | 83 s |
| 5 | 96 | 0 | 0 | 84 s |
| 6 | 96 | 0 | 0 | 83 s |
| 7 | 96 | 0 | 0 | 88 s |
| 8 | 96 | 0 | 0 | 85 s |
| 9 | 96 | 0 | 0 | 87 s |
| 10 | 96 | 0 | 0 | 87 s |

The same `expected` every run, `unexpected: 0` every run. None of the ten red
`apps/web/playwright/activity.spec.ts`, so #440's aborted reload was not seen and
nothing had to be recorded and re-run; had one appeared, its signature would name
that file and it would be #440's, not this case's.

The ticket's own table reports `expected: 89`; this tree's suite is 96 cases,
which is the count above.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers

PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test --reporter=json
bash scripts/factory-verify.sh
```

`scripts/factory-verify.sh` runs the same command as its integration gate and
prints `PASS integration` when the suite is green, or one
`FAIL apps/web/playwright/<file>::<title>` per failing spec. `pnpm verify` does
not run the scenario suite, so the script is the whole gate for a case-level
claim. The changed-lines coverage gate prints nothing for this change: it touches
no file under `packages/core/src`, `apps/api/src` or `apps/web/src`
(docs/agents/adr/0015).

## What this note is not

It is not a kept report of a red run. #390 is out of scope, so the red above is
this tree's own reproduction with the synchronisation removed and the same
induced delay present, which is the evidence the ticket's first criterion allows
in place of one. It is also not a claim about any other Playwright case: the
aborted reload in `apps/web/playwright/activity.spec.ts` is #440's, and the
stability of the rest of the suite is out of scope.
