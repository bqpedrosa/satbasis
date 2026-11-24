# #448 — what the health case waited for, and what it waits for now

Ticket finding: `apps/web/playwright/mock.spec.ts`'s "renders health data served
by the MSW handler" red once in five full-suite runs, with `health-status` not
reading `ok` inside Playwright's default `5 000 ms` expectation. One red in five
runs of one tree, and the gate keeps no report of it (#390), so this note records
the mechanism the case now synchronises on and the runs that prove it.

## The state the red run had not reached

The mock worker had not started.

`apps/web/src/components/mock-provider.tsx` renders `null` while its own state is
`starting`, and leaves it only when `startMockWorker()` resolves — a dynamic
import of `@/mocks/browser` plus MSW's `worker.start()`. Until it resolves
`LocalStoreProvider`'s children, including the mock page's query, are not
mounted, and the health request has no worker to answer it. `page.goto("/mock")`
resolves on the document's `load` event, well before hydration, so the case's
`expect(health-status).toHaveText("ok")` opened its window at `goto`: the
registration, the activation and the first render all had to fit inside the
default `5 000 ms`.

That is the same coupling #441's note measured for the stalled-seed case in the
same file (`apps/web/playwright/evidence/441-stalled-seed.md`): `msw` 2.15.0's
`start()` awaits `network.enable()`, which awaits
`navigator.serviceWorker.register(url, options)` and the worker's `activated`
state. The lines are in the installed package, at
`apps/web/node_modules/msw/lib/browser/index.mjs:1775`, `:2316` and `:2343`, and
that note's `sed` command prints them from a `--frozen-lockfile` install.

## The observable the case now synchronises on

`navigator.serviceWorker.ready`.

After `page.goto("/mock")` and before the first assertion, the case runs:

```ts
await page.evaluate(async () => {
  await navigator.serviceWorker.ready;
});
```

That promise cannot resolve before a worker is active, and an active worker is the
precondition for `MockProvider` to render its children — the readiness `#441`'s
fix used in the same file. Registration and activation therefore fall outside the
expectation window, which now opens where the worker answered rather than at
`goto`. No `timeout` was added, no assertion moved, and nothing in `apps/web/src`
switches a behaviour for a test (ADR-0017).

## The measurement

Targeted, with `CI` unset so the config's `retries` is 0 and a repetition that
fails is `unexpected` rather than `flaky`:

```bash
PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test \
  playwright/mock.spec.ts playwright/activity.spec.ts \
  -g "renders health data served by the MSW handler|writes a note and a counterparty" \
  --repeat-each=5 --workers=6 --reporter=json
```

`expected: 10, unexpected: 0, flaky: 0`, the run's five health repetitions
measured at `1 905 ms`, `2 005 ms`, `1 868 ms`, `982 ms` and `897 ms`.

Full suite, each invocation starting its own server on 3111:

```bash
PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test --reporter=json
```

| Run | expected | unexpected | flaky | duration | the health case |
| --- | --- | --- | --- | --- | --- |
| 1 | 96 | 0 | 0 | 94 s | 2 078 ms |
| 2 | 96 | 0 | 0 | 109 s | 2 148 ms |
| 3 | 96 | 0 | 0 | 113 s | 2 096 ms |

Three consecutive green full-suite runs of the branch, with the case well inside
the default expectation every time.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers

PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test --reporter=json
bash scripts/factory-verify.sh
```

`scripts/factory-verify.sh` runs the same command as its integration gate and
prints `PASS integration` when the suite is green. `pnpm verify` does not run the
scenario suite, so the script is the whole gate for a case-level claim. The
changed-lines coverage gate prints nothing for this note: it touches no file under
`packages/core/src`, `apps/api/src` or `apps/web/src`.

## What this note is not

It is not a kept report of a red run. #390 is out of scope, so the red above is
the ticket's own measurement, and the mechanism is read off `mock-provider.tsx`
and the installed `msw` package rather than recovered from a JSON report. It also
claims nothing about any other Playwright case in this file or elsewhere.
