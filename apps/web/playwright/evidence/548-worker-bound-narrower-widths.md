# #548 — the suite bound measured at the narrower widths (2 and 1)

ADR-0025 declares the worker bound from the host: `cpuBound = max(1, floor(availableParallelism() / 2))`,
with `PLAYWRIGHT_WORKERS` narrowing it and never widening it. Its measurement
(`543-suite-bound.md`) is five separate full-suite runs at width 6 on a 12-core
host. What was not measured was the widths a smaller host resolves to: 2 on a
4-core host and 1 on a 2-core host.

This host reports `availableParallelism() = 12`, and no host reporting fewer
cores is available to this run, so the narrower widths were reached the way the
config itself reaches them — by narrowing through `PLAYWRIGHT_WORKERS`, which
the config clamps to the bound. No run here claims a sub-12-core host.

## The measurement: five separate runs at width 2, five at width 1

Each run is a separate invocation with its own `PLAYWRIGHT_PORT`, `CI` unset so
`retries` is 0, JSON reporter. `--repeat-each` is not used: it measures one case
against one server start, not the suite. The formula the runs narrow through is
held beside the config by `apps/web/src/lib/worker-bound.test.ts` (12 → 6,
4 → 2, 2 → 1, 1 → 1; a request of 64 clamps to 6 and a request of 2 stays 2).

```bash
for n in 1 2 3 4 5; do
  PLAYWRIGHT_PORT=$((3260 + n)) PLAYWRIGHT_WORKERS=2 pnpm --filter @zk-sats/web exec playwright test --reporter=json
  PLAYWRIGHT_PORT=$((3270 + n)) PLAYWRIGHT_WORKERS=1 pnpm --filter @zk-sats/web exec playwright test --reporter=json
done
```

| Run | Port | Workers | `expected` | `skipped` | `unexpected` | `flaky` | Duration |
| --- | --- | --- | --- | --- | --- | --- | --- |
| width 2 · 1 | 3261 | 2 | 125 | 0 | 0 | 0 | 61 390 ms |
| width 2 · 2 | 3262 | 2 | 125 | 0 | 0 | 0 | 58 211 ms |
| width 2 · 3 | 3263 | 2 | 125 | 0 | 0 | 0 | 58 084 ms |
| width 2 · 4 | 3264 | 2 | 125 | 0 | 0 | 0 | 57 924 ms |
| width 2 · 5 | 3265 | 2 | 125 | 0 | 0 | 0 | 57 907 ms |
| width 1 · 1 | 3271 | 1 | 125 | 0 | 0 | 0 | 111 638 ms |
| width 1 · 2 | 3272 | 1 | 125 | 0 | 0 | 0 | 112 566 ms |
| width 1 · 3 | 3273 | 1 | 125 | 0 | 0 | 0 | 112 251 ms |
| width 1 · 4 | 3274 | 1 | 125 | 0 | 0 | 0 | 112 305 ms |
| width 1 · 5 | 3275 | 1 | 125 | 0 | 0 | 0 | 112 414 ms |

1 250 executions, `unexpected: 0`, `flaky: 0` throughout, and each report's
`config.workers` equals the width it ran at (2 or 1). `CI` was unset, so
`retries` resolved to 0 and a failing case would have counted `unexpected`, not
`flaky`. No expectation `timeout`, no `retries` and no wait was added to buy
these greens.

## The tree these runs describe

`git log -1` on the measured tree is `3dc3e3b` plus this change's slices, whose
Playwright-side edit is `apps/web/playwright.config.ts` computing the bound
through `resolveWorkerBound` in `apps/web/src/lib/worker-bound.ts` with
unchanged semantics, held by `worker-bound.test.ts`. The 12-core width-6
measurement in `543-suite-bound.md` stands as that note records it.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup
PLAYWRIGHT_PORT=3261 PLAYWRIGHT_WORKERS=2 pnpm --filter @zk-sats/web exec playwright test --reporter=json
```

`bash scripts/factory-verify.sh` runs the whole suite inside its integration
gate at the host bound; this note reaches no gate, because it touches no file
under `packages/core/src`, `apps/api/src` or `apps/web/src` that a gate reads
for coverage.

## What this note is not

It is not five runs on a 4-core or a 2-core host: no such host ran the suite,
and a run narrowed to a width on a 12-core host is not a run on the host that
width belongs to — the CPUs, the memory and every other tenant still differ.
It repairs no case and claims no cause. It is evidence at the declared
narrower widths, recorded in the shape `543-suite-bound.md` set.
