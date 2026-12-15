# #646 — The composed fix measured: one release render per chart per toggle, no post-settle tail, mutations at the freeze-prototype floor

#644 left two residuals in #642's build and recommended composing two halves
measured separately: stop re-enabling chart animation on the settle timer
after a resize, and freeze the chart wrapper at its pre-burst width during a
resize burst. This note re-runs #644's env-gated headed probe
(`home-sidebar-toggle.spec.ts`, baseline condition) against the composed
change in `useChartAnimation` (ADR-0118) and judges #646's four probe budgets.
The probe skips without `HOME_SIDEBAR_TOGGLE_PROFILE=1`, so this run is
recorded measurement evidence; the gated scenario oracle is
`home-sidebar-charts.spec.ts`, which passes unmodified (below).

## Run

Same condition as #644: headed (`--headed`, a Playwright-launched isolated
profile), 1440×1600 viewport, both chart containers asserted in viewport
(portfolio 518–774px, price 1134–1390px, both 1,104px wide expanded),
120 seeded acquisitions and 731 seeded price points (`bothChartsVisible:
true`, settled path lengths 28,154 / 27,574 chars), 5 toggles per direction,
medians reported, 3,000ms window from the toggle. This host is an Apple M6,
arm64, Darwin, 120Hz headed cadence, as in #644.

```bash
HOME_SIDEBAR_TOGGLE_PROFILE=1 HOME_SIDEBAR_TOGGLE_PROFILE_OUT=<out>.ndjson \
  PLAYWRIGHT_PORT=3417 pnpm --filter @zk-sats/web exec playwright test \
  playwright/home-sidebar-toggle.spec.ts -g baseline --workers=1 --headed \
  --reporter=list
```

## Measurement (medians over 5 toggles per direction)

Per-chart counts; mutations are both charts combined. "Post-settle" is the
probe's after t0+300ms, past the 200ms transition. "Last change" is ms after
t0, per chart. Today's (#642) baseline is #644's headed row.

| Condition | Dir. | Path changes / chart | Post-settle / chart | Last change | Mutations (both) | Max frame gap | Frames >34ms | Long tasks | Max mismatch* | Resize renders / chart |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| #642 baseline (#644) | collapse | 12 | 2 | 1,994 | 2,186 | 29.8ms | 0 | 0 | 26.4px | 16–21 |
| #642 baseline (#644) | expand | 12 | 2 | 2,000 | 2,044 | 30.8ms | 0 | 0 | 26.5px | 16–21 |
| **This change (#646)** | **collapse** | **1** | **1 (at ~489ms)** | **489** | **146** | **12.3ms** | **0** | **0** | **9.6px** | **3 / 2** |
| **This change (#646)** | **expand** | **1** | **1 (at ~489ms)** | **489** | **146** | **10.5ms** | **0** | **0** | **17.4px** | **3 / 2** |

\* The probe's mismatch observable is container-vs-SVG width over
t0…t0+400ms. The single release render lands at ~482–497ms on every toggle,
outside that window, so the one-frame container/SVG step at release is not
in this observable — the same limit #644's footnote recorded for its frozen
prototype (measured 8.4px in-window, release at ~418–443ms). What the window
does show is that no sustained staleness develops while frozen: the whole
chart, container included, stays at its pre-burst width. The chart itself
lags the settled layout by up to the full 208px sidebar delta until its
single release render at ~489ms; the release time is stated here instead.

Every toggle was identical in shape: one path change per chart (the release
render), post-settle change time ~483–497ms in both charts (flip delta 0ms),
mutations exactly 146 (73 per chart) on all 10 toggles, 0 frames >34ms,
0 long tasks, no console errors, page errors or failed requests in any run.

## Budget verdicts (#646 criteria C1–C4)

- **C1, post-settle tail: met.** 1 post-settle path change per chart (the
  single freeze-release render at ~489ms), 0 after t0+600ms, last change
  ≤497ms per chart, both directions — against 2 per chart at ~480ms and
  ~1,980ms today. No settle-flip rewrite and no animation-end rewrite: the
  flag never flips back on a timer.
- **C2, mutations: met.** 146 per toggle against the ≤250 budget (#644's
  freeze prototype measured 154 on its separate build; today ~2,050–2,190).
- **C3, frame gaps: met.** Median max gap 10.5–12.3ms (≤20ms), median
  0 frames >34ms, 0 frames >50ms on any toggle, 0 long tasks — against
  today's ~30ms median max gap.
- **C4, resize renders and mismatch: met as the probe measures them.**
  ≤3 resize renders per chart; in-window (t0…t0+400ms) container-vs-SVG
  mismatch ≤17.4px (≤40px), with the window limit stated above. The frozen
  chart's lag is the single release render at ~489ms.

## Mechanism notes the measurement forced

Two implementation choices in the first composed build measured worse than
the prototype and were replaced before this run; both are recorded so the
numbers above are not read off a different build than the one described:

- **Pinning through React state** (a `frozenWidth` state applied as the
  wrapper's style): 422–454 mutations per toggle and a 208px
  container-vs-SVG mismatch frame at release — the intermediate
  `ResponsiveContainer` render still happens, because the pin lands a
  commit after the first resize step. Pinning the wrapper node's style
  synchronously in the observer callback, before the container's own
  observer delivers, removes that render and lands at the prototype's
  floor (146 here, 154 in #644).
- **Releasing 50ms after the last parent entry** put the release render at
  ~265–296ms, still inside the probe's 400ms mismatch window, where the
  release jump read as one 208px frame. The release quiet period is now
  250ms of parent quiet — restarted by every parent entry while the burst
  moves, so the release keys to burst end, not to a fixed delay from burst
  start — and a mid-transition pause shorter than the whole 200ms
  transition cannot release early on a slower machine. Release renders at
  ~489ms median, inside C1's ≤600ms bound.

## Gated scenario

`pnpm --filter @zk-sats/web exec playwright test
playwright/home-sidebar-charts.spec.ts --workers=1` passes both cases —
"toggling the sidebar on Home settles both charts without replay" (both
directions) and "both charts are settled and static under reduced motion" —
with no console or page errors.

## What this note is not

It is one headed run on this host (120Hz), as #644's was; the cause split
(no re-enable removes the tail, the synchronous pin removes the per-step
renders) is the portable part, and the frame-gap numbers are this machine's.
It claims nothing about non-Home pages, the mobile (`Sheet`) sidebar, or
window-resize bursts beyond the same hook seeing them.
