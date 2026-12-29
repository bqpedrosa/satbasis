# #641 — Home sidebar-toggle lag, measured: the chart animation replay is the tail

#639 reports that toggling the sidebar on Home lags. Home renders two
Recharts areas (`PriceChart`, `PortfolioValueChart`, each
`isAnimationActive={true}` inside the vendored `ChartContainer`'s
`ResponsiveContainer`), and the sidebar width animates over 200ms
(`transition-[width] duration-200` on `[data-slot="sidebar-gap"]` and
`[data-slot="sidebar-container"]` in `components/ui/sidebar.tsx`), so both
chart containers resize continuously during the transition. This note
measures which of the candidate causes accounts for the lag, tries the two
candidate mechanisms live, and names the branch #642 should implement. No
production behaviour changes in this delivery: the temporary A/B builds
below were measurement instruments and are not in the tree. The tree these
runs describe is `77a84cd29a21f2ffbc6a7d017c1078de2415f6c7` (working tree
clean apart from the probe spec and this note). This host is an Apple M6
with `availableParallelism() = 12`, Darwin; timings are this machine's.

## Driving setup and the observable

The probe is `apps/web/playwright/home-sidebar-toggle.spec.ts`, env-gated
so the suite skips it (`HOME_SIDEBAR_TOGGLE_PROFILE=1` runs it). It drives
headless Chromium through the repository's Playwright setup — the
`apps/web/playwright.config.ts` `webServer` (`pnpm build && pnpm start`)
with MSW enabled (`NEXT_PUBLIC_API_MOCKING=enabled`), Desktop Chrome
viewport — after seeding two acquisitions through `seedLedgerRows`
(`ledger-helpers.ts`), so both Home charts render real areas. Every run
toggles the sidebar 9 times (5 collapses from expanded, 4 expansions from
collapsed) and reports medians per direction; the two directions measured
the same within rounding in every condition, so the tables give the
all-toggles median with the range.

Per toggle, installed in the page before the click and removed after a
2,000ms window:

- **Frame timestamps** (`requestAnimationFrame` loop) read alongside the
  sidebar gap width, the area path's `d` hash/length, and each chart's
  container vs SVG width. Frame gaps >34ms/>50ms and counts inside the
  250ms transition window detect dropped frames.
- **`PerformanceObserver` long tasks** in the window.
- **Area path activity** — the replay detector. A replaying animation
  rewrites the path `d` on successive frames for its full 1,500ms
  duration; a non-animated resize changes `d` once per resize step and
  then stops. Counted: path changes, changes after t0+300ms (past the
  200ms transition), distinct path states, and time of the last change.
  t0 is the first frame whose sidebar gap width differs from its initial
  value.
- **ResizeObserver entries** per chart container — counts the continuous
  resize steps the transition produces.
- **MutationObserver records** inside both chart subtrees — the DOM churn
  the main thread pays per condition.
- **Container vs SVG width mismatch** — the stale-size detector for a
  debounced container (SVG keeps the old width while the container moves).

## The measurement

Medians over 9 toggles (range in parentheses where it matters).
"Last path change" is ms after t0; the sidebar itself settles at ~200ms.

| Condition | Resizes / chart | Path changes | Changes after settle | Last path change | Chart mutations | Max frame gap | Long tasks |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline (animation on, transition on) | 12 (12–13) | 92 | 87 | 1,750 (1,734–1,769) | 1,838 | 19.7ms | 0 |
| Transition suppressed at runtime (animation on) | 1 | 92 | 77 | 1,582 (1,549–1,583) | 488 | 17.8ms | 0 |
| Animation off, temporary build (transition on) | 12 (12–13) | 12 | 0 | 200 (200–201) | 1,474 | 18.6ms | 0 |

Both directions, baseline: collapse median last-change 1,750ms, 92 changes,
1,838 mutations; expand 1,750ms, 92, 1,838. No condition dropped a frame
past 34ms at the median (worst single toggle across all runs: one 50.0ms
gap in reduced-motion, one 49.2ms in mechanism 1 below; median 0 frames
over 34ms everywhere), and no long task over 50ms fired in any window.

## Separating the causes

**The replay is real, and it is the tail.** Suppressing the sidebar
transition at runtime (injected `transition: none` on the sidebar gap and
container; one resize step per chart) still produces 92 path changes with
the last at ~1,582ms — a single resize replays the full ~1,500ms area
animation once. With the transition intact, the last resize lands at
~200ms and restarts that replay again, so path activity ends at ~1,750ms:
the charts are still visibly animating about 1.55s after the sidebar has
settled. That lingering motion is the lag a user sees on this host, where
frames themselves never drop.

**The continuous resize itself is the in-window churn, not a frame
problem here.** With animation off, the path changes exactly once per
resize step (12), the last at 200ms — the transition end — and nothing
changes after settle. What resize alone costs is re-render churn during
the 200ms: 1,474 chart mutations across the 12 steps of two charts, at
healthy frame gaps on this machine (median max gap 18.6ms, zero long
tasks). Baseline adds the animation's own per-frame attribute writes on
top (1,838 total). So the split is: replay accounts for the entire
~1,550ms post-settle tail and 92 progressive path states per toggle;
continuous resizing accounts for the ~200ms in-window re-render cost and
settles cleanly once animation is off. On slower hardware the in-window
churn is the part that could drop frames; it did not here, and this note
does not claim it does.

**Reduced motion changes nothing today.** With `prefers-reduced-motion`
emulated, the baseline repeats almost exactly (median last-change
1,747ms, 92 changes, 1,834 mutations): Recharts'
`isAnimationActive` does not consult the media preference. Any
reduced-motion behaviour has to come from our wrapper, not the library.

## Candidate mechanisms tried

Temporary builds only; none of this code is in the landed diff.

### 1. Hold animation off while resizing, re-enable after settle

Prototype in both chart components: a `ResizeObserver` on the chart
container sets `resizing` on every entry and clears it 250ms after the
last one; `isAnimationActive={!resizing}`.

Result (9 toggles, medians): 13 path changes, **1 after settle**, distinct
states 14, last path change at 483–500ms — the 250ms settle debounce plus
one discrete change when the flag flips back. **Re-enabling does not
restart the animation**: after the re-enable there is one path rewrite,
not a fresh 1,500ms progression (contrast the 92-change replay). Mutations
stay at the animation-off floor (1,478), because the chart still
re-renders at each resize step with animation off; mechanism 1 removes
the replay tail, not the per-step re-render. Mount and data-change
animation are untouched by construction (the flag is only off while a
resize is in flight), subject to the fix ticket's unit cases.

### 2. ResponsiveContainer debounce (~the transition length)

`ResponsiveContainer` accepts `debounce` (Recharts 3.11.3, default 0), but
the vendored `ChartContainer` does not expose it: its props are
`ComponentProps<"div">` plus `config`/`children`/`initialDimension`, and
everything else spreads onto the div. Passing `debounce` from our
composition layer is therefore a type error and a stray DOM attribute;
reaching it without editing `components/ui/chart.tsx` would mean forking
the vendored container (its `ChartContext`/`useChart` are not exported, so
`ChartTooltipContent` cannot be reused under a home-grown
`ResponsiveContainer` either). To measure it anyway I temporarily added
`debounce={200}` in the vendored file, built, ran, and reverted.

Result (9 toggles, medians): mutations fall to 488 (one chart render per
toggle instead of twelve), but the single late resize still replays the
full animation — 92 path changes, last at **1,951ms**, worse than
baseline — and the SVG sits at the stale size throughout the window:
**max container-vs-SVG mismatch 208px** (the full 256px→48px sidebar
delta), sustained until the debounce fires. Debounce alone trades
in-window churn for stale geometry and a later replay tail. It is the
wrong mechanism on its own, and not reachable cleanly from our layer
besides.

## Browser checks (test-strategy oracle)

During every run the probe records console errors, page errors, failed
requests and ≥400 responses in the running app:

- **Console: 0 errors, 0 page errors in all six runs** (baseline,
  no-transition, reduced-motion, animation-off, mechanism 1, mechanism
  2). No console error to record.
- **Network:** no ≥400 response in any run. Two runs (the first baseline
  and the mechanism-2 build) recorded three `requestfailed` RSC
  prefetches (`GET /activity?_rsc=…`, `/sources`, `/settings`) — aborted
  prefetches at navigation, absent from the other four runs; recorded
  here because the probe saw them, not attributed to the toggle.
- **Layout:** both chart areas present after every toggle sequence
  (asserted count 2); the mismatch observable above is the layout result
  — ≤17.8px transient per-frame lag with the transition intact, 208px
  stale under debounce.

## Recommendation

**Branch: the chart wrapper.** #642 should implement mechanism 1 in one
shared composition wrapper in `apps/web/src/components` (both charts
migrate to it): animation on for mount/data change, held off while the
chart container is resizing (re-enabled after a short settle, which this
measurement shows does not restart it), and off entirely under
reduced-motion — the preference Recharts ignores, measured above. The
vendored `components/ui` primitives stay untouched; the wrapper composes
around `ChartContainer`, exactly as the prototype did locally.

**Untaken branch: shell composition.** The sidebar's 200ms width
transition is not indicted: suppressing it still leaves the full replay
(1,582ms tail, 92 changes), and with animation off the transition
completes in its own 200ms with no dropped frames or long tasks on this
host. Changing the shell would not remove the replay a single resize
triggers. The debounce variant of the shell/sizing branch is likewise
untaken: it needs a vendored edit (or a forked container) to reach, holds
the chart 208px stale, and still ends in a full replay at 1,951ms.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers
HOME_SIDEBAR_TOGGLE_PROFILE=1 PLAYWRIGHT_PORT=3123 \
  pnpm --filter @zk-sats/web exec playwright test \
  playwright/home-sidebar-toggle.spec.ts --workers=1 --reporter=list
```

`--workers=1` keeps the timing windows free of parallel load;
`PLAYWRIGHT_PORT` must be free (never 3000). The probe prints one
`PROFILE_RESULT` JSON line per condition and, with
`HOME_SIDEBAR_TOGGLE_PROFILE_OUT=<path>` set, appends one JSON object per
condition to that file. Without the env flag the spec skips, so the suite
is unchanged. The A/B builds in this note were temporary local edits
(animation flipped off; the resize-hold prototype; `debounce={200}` in
the vendored container) — re-creating them is the rerun path for those
rows, and none of them is in the landed diff.

## What this note is not

It is not a frame-drop reproduction: on this host no condition dropped
frames or fired a long task at the median, so the lag is characterised
here as replay tail plus in-window churn, not measured jank — a slower
machine may additionally jank on the 1,474-mutation resize floor, which
mechanism 1 does not reduce and which the untaken shell branch (or
debounce composed with the hold-off) would have to address. It claims
nothing about non-Home pages, mobile (`Sheet`) sidebar behaviour, or
window-resize (as opposed to sidebar-driven) chart resizing beyond what
the same `ResizeObserver` prototype would see. Headless timings are this
machine's; the cause split (single-resize replay vs per-step updates) is
the portable part.
