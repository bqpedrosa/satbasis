# #543 — the suite's declared worker bound, and the five runs taken at it

Ticket finding: `apps/web/playwright` holds 119 cases, `fullyParallel: true` with one
shared `webServer` (`pnpm build && pnpm start --port ${PORT}`), and `retries` is 0
outside CI. Five full runs of the tree at `34c4b7c4` (2026-11-30) gave three greens
and two reds, the two red draws naming three different cases. Every named case then
passed 5/5 in its own run against its own server, so no case is broken on its own and
the red draws are suite-level. The ticket's decision is to bound the workers, declare
the bound in the config, and measure `n` consecutive greens at it rather than repair a
case: a repair cannot be specified from a cause nobody read, and a green bought with
`retries` would hide the same red.

## The five draws the ticket carries, at `34c4b7c4`

`PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test --reporter=json`,
implicit workers, `retries: 0`:

| Draw | Verdict | Case, when red |
| --- | --- | --- |
| 1 | green (`105 expected`) | — |
| 2 | green | — |
| 3 | red | `apps/web/playwright/settings.spec.ts::refuses the wrong passphrase and leaves the data alone` |
| 4 | red | `apps/web/playwright/portfolio.spec.ts::names a missing backup instead of counting zero days` (`Test timeout of 30000ms exceeded`) and `apps/web/playwright/price.spec.ts::renders the mocked price and drives the range through the URL` (`getByTestId('price-spot')` not found inside its 5 s) |
| 5 | green | — |

Each of the three cases then passed 5/5 alone with `--repeat-each=5` against its own
server (`settings` 5 expected / 0 unexpected, `portfolio` 5/0, `price` 5/0).

## The declared bound

`apps/web/playwright.config.ts` computes the bound from the host's usable cores and
keeps a narrow request at or below it:

```ts
const cpuBound = Math.max(1, Math.floor(availableParallelism() / 2));
const requestedWorkers = Number(process.env.PLAYWRIGHT_WORKERS);
const workerBound =
  Number.isInteger(requestedWorkers) && requestedWorkers > 0
    ? Math.min(requestedWorkers, cpuBound)
    : cpuBound;
```

`workers: process.env.CI ? 1 : workerBound`. This host reports
`availableParallelism() = 12`, so `cpuBound` is 6 — the width Playwright picked
implicitly for the suite before the change, now a number a reader finds in the config
and the reports print. `CI` keeps its single worker, which is a narrowing.

Two narrowed runs on 2026-12-08, each printing its own header:

| Command | Header | Result |
| --- | --- | --- |
| `PLAYWRIGHT_PORT=3250 PLAYWRIGHT_WORKERS=64 pnpm --filter @zk-sats/web exec playwright test playwright/settings.spec.ts` | `Running 11 tests using 6 workers` | 11 passed |
| the same with `PLAYWRIGHT_WORKERS=2` | `Running 11 tests using 2 workers` | 11 passed |

A request of 64 resolves to 6 and never above it; a request of 2 narrows to 2.

## The measurement: `n = 5` separate full-suite runs at the declared bound

`n` is 5 because five is the sample that produced the ticket's reds, and a smaller
sample cannot tell "the bound is the cause" from "this draw happened to be green".
Each run is a separate invocation with its own `PLAYWRIGHT_PORT` (3241–3245), because
only a separate run reaches a cause tied to the `webServer` lifecycle —
`reuseExistingServer: !CI` would otherwise hand a later run the earlier run's server.
`--repeat-each` measures one case against one server start and is not this claim.

```bash
for n in 1 2 3 4 5; do
  PLAYWRIGHT_PORT=$((3240 + n)) pnpm --filter @zk-sats/web exec playwright test --reporter=json
done
```

| Run | Port | `expected` | `skipped` | `unexpected` | `flaky` | Duration |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 3241 | 119 | 0 | 0 | 0 | 23 155 ms |
| 2 | 3242 | 119 | 0 | 0 | 0 | 22 779 ms |
| 3 | 3243 | 119 | 0 | 0 | 0 | 23 290 ms |
| 4 | 3244 | 119 | 0 | 0 | 0 | 23 062 ms |
| 5 | 3245 | 119 | 0 | 0 | 0 | 23 125 ms |

595 executions, `unexpected: 0`, `flaky: 0`, each report's `config.workers` reading 6.
`CI` was unset, so `retries` resolved to 0 and a failing repetition would have counted
`unexpected`, not `flaky`. This change adds no expectation `timeout` — the diff
carries no file under `apps/web/playwright/` whose name ends `.spec.ts`, and no `use`
or `webServer` field moved.

The three cases the ticket's red draws named ran in every draw. Each report was read
for its titles, and each was found at the line this tree holds it:

| Case | File:line | Drawn in |
| --- | --- | --- |
| `refuses the wrong passphrase and leaves the data alone` | `settings.spec.ts:202` | runs 1–5 |
| `names a missing backup instead of counting zero days` | `portfolio.spec.ts:428` | runs 1–5 |
| `renders the mocked price and drives the range through the URL` | `price.spec.ts:5` | runs 1–5 |

## The tree these runs describe

`git log -1` on the measured tree is `ac8228a` plus this change's slices, whose only
Playwright-side edit is `apps/web/playwright.config.ts`; no case, no module the suite
drives and no `expect.timeout` was touched. The earlier two full runs recorded in
`context.md` (2026-12-08, `ac8228a`, implicit workers) were also green at
`119 expected / 0 unexpected`, so this note's five extend a series the same bound
produced rather than standing alone.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup
PLAYWRIGHT_PORT=3241 pnpm --filter @zk-sats/web exec playwright test --reporter=json
```

`bash scripts/factory-verify.sh` runs the whole suite inside its integration gate and
prints `PASS integration` when it is green; the changed-lines coverage gate prints
nothing for this note, because it touches no file under `packages/core/src`,
`apps/api/src` or `apps/web/src`.

## What this note is not

It is not a kept report of a red run (#390): the reports behind the table are the
runs' own JSON, and the gate prints its own signatures. It repairs no case — #531 and
#534 were repaired by `928f077` (#482), whose two notes carry the cause and the runs
(`482-activity-keyboard-edit.md`, `482-activity-pointer-edit.md`) — and it claims no
cause for the ticket's three red cases beyond their being suite-level. It adds no
`retries`, no expectation `timeout` and no wait, and nothing checks it.
