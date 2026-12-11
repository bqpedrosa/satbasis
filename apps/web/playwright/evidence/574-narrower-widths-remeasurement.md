# #574 — the named cases re-measured at the narrower widths (2 and 1) on HEAD

#548 (`a18c662`) measured the suite at worker widths 2 and 1 in five separate
runs each, all clean. Its preliminary runs then held six one-off events across
five distinct cases, at inflated durations (552,961 ms at width 2; 705,871 ms
and 499,050 ms at width 1), with no cause recorded and no case repeating. This
note is a fresh measurement of those five cases on the current HEAD, in the
same protocol, claiming no cause.

The tree these runs describe is `c9bf18a4ab9e73f82f606761c751c6e144ef8028`
(`git log -1` before any run, working tree clean). It is three docs commits
past #548 (`a18c662`): `ac94de9`, `8858a72`, `c9bf18a`. The diff from `a18c662`
to HEAD touches no file under `apps/web/src`, `apps/web/playwright`,
`apps/api/src` or `packages/core/src`, so no `apps/web` source change since
#548 is in the tree measured. This host reports
`availableParallelism() = 12`; the narrower widths were reached the way the
config reaches them — by narrowing through `PLAYWRIGHT_WORKERS`, which
`resolveWorkerBound` (`apps/web/src/lib/worker-bound.ts`, consumed by
`apps/web/playwright.config.ts`) clamps to the bound. No run here claims a
sub-12-core host, and the bound's semantics did not move.

## The cases measured, and what each synchronises on

Every navigation below goes through `gotoSettled`/`reloadSettled` in
`apps/web/playwright/settle.ts` (ADR-0076): the helper resolves once the
document publishes at least one `[data-gate-state]` and none of them reads
`starting`. It takes no timeout of its own. Each case then synchronises on its
own assertion observable:

- `sources.spec.ts:1142` — "removes a source that owns no entries, with its
  stored key": settle gate on `gotoSettled(page, "/sources")`, then
  `source-row` counts (4, then 3 after removal), `remove-source-revoke` and
  `remove-source-confirm` visibility, and a poll of the stored key to `null`.
- `sources.spec.ts:1176` — "removes a scanned wallet's chain state and scans
  it again on a re-add": settle gate on `/sources`, then polls of the wallet's
  address-row count (above 0 after the add, 0 after removal, above 0 under the
  new source id after the re-add).
- `wallet-history.spec.ts:98` — "C9 — a sync keeps the deeper walk's coverage
  and receives beyond the default limit": settle gate on `/sources`, the
  `?walletLateReceive=1` and `/activity?walletLateReceive=1` navigations, the
  `wallet-found` texts ("40 addresses", "2 outputs", "135,000 sats", then
  "60 addresses", "3 outputs", "160,000 sats"), the 15 s
  `wallet-extension-answer` visibility and `wallet-scan-now` enabled waits,
  and the late activity row.
- `wallet-spend.spec.ts:21` — "records a spend as a movement paired with its
  destination receipt and values it from the original acquisition": settle
  gate on `/sources?walletSpend=1`, `/activity?walletSpend=1`,
  `/sources?walletSpend=2`, `/activity?walletSpend=2` and `/?walletSpend=2`,
  the classify-confirm count reaching 0 within 15 s, `wallet-scan-now`
  disabled then enabled within 15 s, the "Transfer out" / "Paired" movement
  row, and the portfolio holdings and cost basis.
- `activity.spec.ts:420` — "marks a row whose source is gone and leaves a live
  source unqualified": settle gate via `seedOneLiveAccount`'s
  `gotoSettled(page, "/activity")` (with `activity-row` count 3), then the
  source-cell texts — "Strike" for the live row, "Strike (removed source)" for
  the vanished row, and "Gone Wallet (removed source) → Strike" for the pair.

The stale Found-column case the ticket's first finding named is not work this
run owes: `sources.spec.ts:369`'s tooltip case expects `135,000 sats` at
`:428` since `18b3f6f` (#582, under ADR-0101), agreeing with the file's three
sibling `wallet-found` expectations (`:296`, `:309`, `:593`). That case passed
in all ten runs below, so the figure reads green on this tree as measured.

## The measurement: five separate runs at width 2, five at width 1

Each run is a separate invocation with its own `PLAYWRIGHT_PORT` (checked free
before its run; never 3000), `CI` unset so `retries` is 0, and the JSON
reporter written to a scratch file per run. `--repeat-each` is not used: it
measures one case against one server start, and this claim is suite-level
(`docs/agents/test-strategy.md` §Rules, agents ADR-0030).

```bash
for n in 1 2 3 4 5; do
  env -u CI PLAYWRIGHT_PORT=$((3360 + n)) PLAYWRIGHT_WORKERS=2 \
    pnpm --filter @zk-sats/web exec playwright test --reporter=json
done
for n in 1 2 3 4 5; do
  env -u CI PLAYWRIGHT_PORT=$((3370 + n)) PLAYWRIGHT_WORKERS=1 \
    pnpm --filter @zk-sats/web exec playwright test --reporter=json
done
```

| Run | Port | Workers | `expected` | `skipped` | `unexpected` | `flaky` | Duration |
| --- | --- | --- | --- | --- | --- | --- | --- |
| width 2 · 1 | 3361 | 2 | 125 | 0 | 0 | 0 | 62 010 ms |
| width 2 · 2 | 3362 | 2 | 125 | 0 | 0 | 0 | 58 119 ms |
| width 2 · 3 | 3363 | 2 | 125 | 0 | 0 | 0 | 57 946 ms |
| width 2 · 4 | 3364 | 2 | 125 | 0 | 0 | 0 | 58 296 ms |
| width 2 · 5 | 3365 | 2 | 125 | 0 | 0 | 0 | 58 579 ms |
| width 1 · 1 | 3371 | 1 | 125 | 0 | 0 | 0 | 112 640 ms |
| width 1 · 2 | 3372 | 1 | 125 | 0 | 0 | 0 | 112 738 ms |
| width 1 · 3 | 3373 | 1 | 125 | 0 | 0 | 0 | 112 693 ms |
| width 1 · 4 | 3374 | 1 | 125 | 0 | 0 | 0 | 111 984 ms |
| width 1 · 5 | 3375 | 1 | 125 | 0 | 0 | 0 | 111 985 ms |

1 250 executions, `unexpected: 0`, `flaky: 0` throughout, and each report's
`config.workers` equals the width it ran at (2 or 1). Width 2 ran
57,946–62,010 ms and width 1 ran 111,984–112,738 ms — overlapping
#548's recorded ranges (57,907–61,390 ms at width 2; 111,638–112,566 ms
at width 1), with the width-2 and width-1 maxima slightly above #548's,
and none of the preliminary inflated durations recurring. All five
named cases, and the `sources.spec.ts:369` tooltip case, passed in every run.
`CI` was unset, so `retries` resolved to 0 and a failing case would have
counted `unexpected`, not `flaky`. No expectation `timeout`, no `retries` value
and no wait was added to buy these greens, and no raw `page.goto(`/`page.reload(`
appears outside `settle.ts` (and `csp.spec.ts`). No case reproduced, so no gate
state was stalled on and no repair was read from one.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup
env -u CI PLAYWRIGHT_PORT=3361 PLAYWRIGHT_WORKERS=2 pnpm --filter @zk-sats/web exec playwright test --reporter=json
env -u CI PLAYWRIGHT_PORT=3371 PLAYWRIGHT_WORKERS=1 pnpm --filter @zk-sats/web exec playwright test --reporter=json
```

`bash scripts/factory-verify.sh` classifies this delivery docs-only (the note
touches no file under `packages/core/src`, `apps/api/src` or `apps/web/src`
that a gate reads for coverage), so the ten runs above are the integration
evidence for the measurement.

## What this note is not

It is not five runs on a 4-core or a 2-core host: no such host ran the suite,
and a run narrowed to a width on a 12-core host is not a run on the host that
width belongs to — the CPUs, the memory and every other tenant still differ.
It repairs no case and claims no cause: clean runs on HEAD do not explain the
preliminary inflated runs (552,961 ms at width 2; 705,871 ms and 499,050 ms at
width 1) #548's observation cited, exactly as #548's own clean runs repaired no
case and claimed no cause. It is evidence at the declared narrower widths,
recorded in the shape `548-worker-bound-narrower-widths.md` set.
