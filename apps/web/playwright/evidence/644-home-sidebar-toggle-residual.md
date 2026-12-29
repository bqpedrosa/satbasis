# #644 — Residual in-window chart churn after #642, measured: the settle re-enable leaves two post-settle rewrites per chart, and freezing plus not re-enabling on the settle timer is the chart-wrapper fix

#642 held chart animation off while a chart resizes and re-enabled it after a
250ms settle (`useChartAnimation`, ADR-0117). It removed the 1,500ms replay
tail #641 measured, and deliberately left two residuals: the per-step
`ResponsiveContainer` re-render churn inside the sidebar's 200ms transition,
and one discrete path rewrite per chart when animation re-enables after the
settle. The maintainer reports the toggle is now better but still flaky,
both directions, worse with both Home charts visible. This note measures
that residual in the both-visible condition, separates its causes, tries
the candidate mechanisms live as temporary builds, and names the branch and
mechanism for the follow-on fix child of #639. No production behaviour
changes in this delivery: only this note and the extended env-gated probe
(`apps/web/playwright/home-sidebar-toggle.spec.ts`) are in the tree. The
tree these runs describe is `5d94921` (#642 as landed) plus the probe
extension. This host is an Apple M6, `availableParallelism() = 12`, arm64,
Darwin; its display refreshes at 120Hz, which the headed runs below use.

## Driving setup and the observables

The probe is #641's, extended for this ticket and still env-gated
(`HOME_SIDEBAR_TOGGLE_PROFILE=1` runs it; without the flag the suite skips
it, unchanged from #641). It drives Chromium through the repository's
Playwright setup — the `apps/web/playwright.config.ts` `webServer`
(`pnpm build && pnpm start`) with MSW enabled
(`NEXT_PUBLIC_API_MOCKING=enabled`) — **headed** (`--headed`, a
Playwright-launched isolated profile; no person's own browser or profile is
attached), because the first headed baseline reproduced a post-settle
rewrite the headless run mostly truncated (below). A headless baseline at
the same seeding is reported for comparison.

**Both-charts-visible condition.** #641 seeded two acquisitions and ran
headless at the Desktop Chrome viewport (1280×720), where the second Home
chart sits below the fold. Here the probe sets a 1440×1600 viewport before
seeding and asserts, per run, that both chart containers' bounding boxes
lie inside the viewport (portfolio chart top 518px–bottom 774px, price
chart 1134px–1390px, both 1,104px wide at expanded sidebar; recorded
`bothChartsVisible: true` in every run). Visibility is the maintainer's
reported worse condition; on this host it changes paint/composite area,
and the tall viewport also makes the headed 120Hz frame cadence the
measurement cadence.

**Seeded data volume.** 120 weekly synthetic acquisitions from
2023-01-07 (no real personal data) and a stored USD price series of 731
daily points, 2023–2024, seeded through `seedLedgerRows`' `events` and
`prices`. Both charts downsample to at most 300 rendered points (LTTB in
`@zk-sats/core`), so the rendered areas are 28,154 chars (portfolio) and
27,574 chars (price) of path data; the larger seed mainly buys a realistic
multi-year holdings step-series for the portfolio chart and a full-length
price path, where #641's two rows rendered whatever the MSW series and two
holdings steps produced. The volume change is therefore justified as
"a real multi-year ledger's shape", with the honest limit that rendered
point count is capped at 300 either way.

**Per toggle** (5 collapses + 5 expansions per condition, medians and
ranges reported; both charts measured separately): the probe installs, in
the page before the click, a `requestAnimationFrame` sampler (sidebar gap
width, each chart's area path hash/length, container and SVG widths),
per-chart `ResizeObserver` and `MutationObserver` recorders, and a
`PerformanceObserver` for long tasks, then samples a 3,000ms window from
the toggle (t0 = first frame the sidebar gap moves). Reported per chart:
resize steps, mutation records, path changes with timestamps (post-settle
= after t0+300ms, past the 200ms transition), the delta between the two
charts' last post-settle change times (the settle-flip stagger), frame
gaps inside the transition window (t0…t0+250ms), long tasks in the window,
and container-vs-SVG width mismatch (t0…t0+400ms). The 3,000ms window is
#644's change from #641's 2,000ms: the baseline's last rewrite lands at
flip + ~1,500ms ≈ 1,970–2,020ms, which a 2,000ms window truncates on
roughly half the toggles (see the headless row).

Exact commands (log/JSONL per run under the worktree root, ports free):

```bash
# baseline build: baseline + transition-suppressed + reduced-motion, headed
HOME_SIDEBAR_TOGGLE_PROFILE=1 HOME_SIDEBAR_TOGGLE_PROFILE_OUT=<out>.ndjson \
  PLAYWRIGHT_PORT=3131 pnpm --filter @zk-sats/web exec playwright test \
  playwright/home-sidebar-toggle.spec.ts --workers=1 --headed --reporter=list
# animation-off floor / debounce / frozen: same form, -g baseline,
# PLAYWRIGHT_PORT=3132/3133/3130, on the temporary builds described below
# headless comparison: same form without --headed, PLAYWRIGHT_PORT=3124
```

`--workers=1` keeps the timing windows free of parallel load.

## The measurement (headed, both charts visible, medians over 5 toggles)

Per-chart path counts; mutations are both charts combined (per-chart
medians are within ~1% of half the combined figure, and the two charts'
post-settle change times are identical on every toggle — see the stagger
row). "Last change" is ms after t0, per chart.

| Condition | Dir. | Path changes / chart | Post-settle / chart | Last change | Mutations (both) | Max frame gap | Frames >34ms | Long tasks | Max mismatch |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline (#642) | collapse | 12 [12–13] | 2 [2–2] | 1,994 [1,968–2,023] | 2,186 [2,036–2,344] | 29.8ms | 0 | 0 | 26.4px |
| Baseline (#642) | expand | 12 [10–14] | 2 [2–2] | 2,000 [1,978–2,002] | 2,044 [1,898–2,340] | 30.8ms | 0 [0–3] | 0 | 26.5px |
| Animation off (floor, temp build) | collapse | 9 [8–11] | 0 | 232 [222–240] | 2,186 [1,882–2,332] | 32.0ms | 0 | 0 | 26.1px |
| Animation off (floor, temp build) | expand | 10 [10–10] | 0 | 235 [225–242] | 2,182 [2,174–2,186] | 30.9ms | 0 | 0 | 26.2px |
| Transition suppressed (runtime) | collapse | 3 | 1 (end only) | 1,782 [1,776–1,783] | 154 | 16.0ms | 0 | 0 | 208px* |
| Transition suppressed (runtime) | expand | 3 | 1 (end only) | 1,776 [1,774–1,783] | 154 | 16.1ms | 0 | 0 | 208px* |
| Reduced motion (#642) | collapse | 10 [9–12] | 0 | 233 [227–235] | 2,040 [2,028–2,332] | 32.3ms | 0 | 0 | 26.7px |
| Reduced motion (#642) | expand | 11 [9–11] | 0 | 235 [224–236] | 2,328 [2,032–2,332] | 28.3ms | 0 | 0 | 26.1px |
| Debounce+hold-off (temp build) | collapse | 3 | 3 [2–3] | 1,975 [1,967–1,984] | 154 | 9.7ms | 0 | 0 | 208px |
| Debounce+hold-off (temp build) | expand | 3–4 | 3 [2–3] | 1,975 [1,966–1,981] | 154 [154–308] | 10.6ms | 0 | 0 | 208px |
| Frozen size (temp build) | collapse | 3 | 3 [3–3] | 2,185 [2,184–2,194] | 154 | 9.9ms | 0 | 0 | 8.4px† |
| Frozen size (temp build) | expand | 3 | 3 [3–3] | 2,192 [2,184–2,201] | 154 | 10.4ms | 0 | 0 | 8.6px† |

\* With the transition suppressed the sidebar jumps the full 208px in one
frame; the mismatch is that one-frame step, not sustained staleness.
† Frozen: container-vs-SVG mismatch stays small because the whole chart
is frozen; the chart itself lags the settled layout by up to the full
208px sidebar delta until its single release render (~420–440ms). The
probe's mismatch observable does not measure that lag; the release time
and size are stated here instead.

Headless baseline (same seeding, 2,000ms window, for the record): median
12 path changes/chart, 1 post-settle/chart (the ~483–501ms flip; the
animation-end rewrite at flip+1,500ms fell outside the window on 9 of 10
toggles), 1,616 mutations [1,598–1,756], median max frame gap 38.2ms with
a median of 1 frame >34ms and 0 >50ms, 0 long tasks, mismatch ≤35px. The
headless cadence (12–13 resize steps at ~60Hz sampling) versus headed
(16–21 steps at 120Hz) is the refresh-rate difference, not a code
difference.

**The settle-flip stagger is zero.** On every baseline toggle, headed and
headless, both charts' post-settle change times are identical to the
millisecond (flip delta median 0, range [0–0], 40 of 40 toggles across
runs): the two charts' `ResizeObserver` bursts end in the same frame and
their 250ms timers expire together. The post-settle pattern per chart on
the #642 build is exactly two rewrites — one at the settle flip
(~467–501ms, both directions) and one at flip + ~1,500ms
(~1,968–2,023ms), i.e. the end of the Recharts animation that re-enabling
starts. Intermediate animation frames do not change the sampled path
hash (start and settled geometry coincide after a resize), so what a user
sees is two discrete pops per chart, both charts together, the second
~1.5s after the sidebar has settled.

## Separating the causes (how much of the reported flake each accounts for)

- **The settle re-enable accounts for the entire post-settle tail.**
  Animation-off (the floor #642's hold-off already achieves during the
  window) has 0 post-settle changes and its last change at the transition
  end (~232ms), at unchanged mutation counts. Suppressing the sidebar
  transition at runtime still leaves the flip rewrite and the
  animation-end rewrite (last change ~1,776–1,782ms, one resize): a single
  resize suffices, so the tail is caused by re-enabling animation after a
  resize-settle, not by the shell. On the current build that is 2
  post-settle rewrites per chart per toggle at ~480ms and ~1,980ms — the
  "still flaky after it settles" the maintainer reports, now measured in
  the both-visible condition with the second rewrite inside the window.
- **The in-window churn accounts for the mutation volume and the frame
  gaps, and nothing else on this host.** With the transition intact both
  charts re-render at each of 16–21 resize steps: ~2,050–2,190 mutations
  per toggle (animation off does not reduce it: 2,182–2,186 — the floor
  is the per-step render, as #641 found). Median max frame gap in the
  transition window is ~30ms (120Hz cadence; occasional single toggles
  reach 34–45ms), median 0 frames >34ms, 0 >50ms, and 0 long tasks in
  every condition. So on this machine the churn is real work (and the
  part a slower machine would jank on) but it does not drop frames here;
  the perceived flake in this condition is the two post-settle pops, with
  the churn as the standing cost underneath.
- **Reduced motion is already clean post-settle** (0 post-settle changes,
  last ~233ms, #642's gating working) at the same in-window churn.

## Candidate mechanisms tried (temporary builds only; none in the diff)

### 1. `ResponsiveContainer` debounce composed with the landed hold-off

Temporary `debounce={200}` on the vendored container's
`ResponsiveContainer`, hold-off untouched. Composing it removes the
replay #641 measured for debounce alone (no 92-change progression): the
debounced render lands once at ~406–437ms with animation still held off.
But mutations fall to 154 (−93%) at the cost of the SVG sitting a full
208px stale through the window, and the settle flip (~467–477ms) and its
animation-end rewrite (~1,966–1,984ms) both remain — 3 post-settle changes
per chart, last change unchanged at ~1,975ms. **Reachability:** not from
our composition layer. The vendored `ChartContainer`
(`components/ui/chart.tsx`) exposes no `debounce` (its props spread onto
the div), so this needs a vendored edit — barred by CONTRIBUTING §7.2
unless the maintainer decides otherwise at merge — or a forked container
whose `ChartContext`/`useChart` are not exported (#641's finding).

### 2. Frozen chart size during the sidebar transition

Temporary prototype in `useChartAnimation` (our wrapper, not vendored):
on the first resize entry of a burst, pin the wrapper div to its
pre-burst width; on release (400ms after the burst start in the
prototype) the chart renders once at its settled size, with the landed
hold-off still in force. Result: resize steps per chart fall to 3,
mutations to 154 (−93%), median max frame gap ~10ms, no frames >34ms, no
long tasks. But composed with the current settle re-enable it keeps the
whole tail and pushes it later: release render ~418–443ms, flip
~675–694ms, animation-end ~2,184–2,201ms — 3 post-settle changes per
chart, last change *later* than baseline. Frozen alone fixes the churn,
not the pops. **Reachability:** yes, from our composition layer — the
wrapper div and hook are ours (`chart-animation.tsx` plus the wrapper div
each chart already renders); no `components/ui/` edit is needed. (The
prototype's first attempt also measured a failure mode worth recording:
re-freezing on the release entry pins the chart indefinitely; the fix
ticket's release must be one-shot per burst.)

### 3. Shared/synchronised settle across both charts — not built, by the conditional

#644 asks for this only if the per-chart settle-flip rewrite proves
material as a stagger. It does not: the flip delta between the charts is
0ms on 40 of 40 baseline toggles (headed and headless, both directions),
because both bursts end in the same frame. Synchronising identical times
cannot remove either rewrite; the material part is the rewrites
themselves (2 per chart), which the animation-off floor shows are caused
by re-enabling, not by stagger. Untaken on that evidence; a shared settle
would only be worth building if a future condition showed a non-zero
delta.

### 4. The shell/transition branch — re-examined, not indicted

Suppressing the transition at runtime (injected `transition: none`)
leaves 3 path changes per chart ending at ~1,780ms — the flip and
animation-end rewrites survive a single resize — while confirming the
transition itself is what creates the 16–21 resize steps and ~2,100
mutations. The shell owns the churn volume but not the tail; changing the
transition would also change the sidebar's motion for every page, for a
tail it does not cause. Untaken (below).

## Browser checks (test-strategy oracle)

During every run the probe records console errors, page errors, failed
requests and ≥400 responses in the running app:

- **Console: 0 errors, 0 page errors in all runs** (headed baseline,
  transition-suppressed, reduced-motion, animation-off, debounce, frozen;
  headless baseline). No console error to record.
- **Network:** no failed request and no ≥400 response in any #644 run.
  (The three aborted RSC prefetches #641 recorded were not seen here.)
- **Layout:** both chart areas present and inside the viewport after
  every toggle sequence (asserted count 2, asserted boxes above); the
  mismatch observables in the table are the layout result — ≤35px
  transient per-frame lag on the #642 build, 208px sustained stale under
  debounce, frozen-chart lag up to 208px until release under freeze.

## Recommendation

**Branch: the chart wrapper.** The follow-on fix child of #639 should
change `useChartAnimation` in `apps/web/src/components/chart-animation.tsx`
(the wrapper both Home charts already compose) in two parts: **(a)** stop
re-enabling chart animation on the settle timer after a resize — the flag
returns only on mount or data change, so a sidebar toggle produces no
flip rewrite and no animation-end rewrite (the animation-off floor proves
both vanish when the flag never flips back, at no mutation cost); and
**(b)** freeze the wrapper at its pre-burst width during a resize burst
and release it once to the settled size, which measured mutations fall
from ~2,100 to 154 and median max frame gap from ~30ms to ~10ms.
Both parts are reachable from our composition layer with no vendored
edit: the hook and the wrapper div are ours, per CONTRIBUTING §7.2.

**Untaken branches.** Shell composition (transition/toggle wiring): the
transition creates the resize steps but not the tail — suppressing it
still ends at ~1,780ms — so it is not changed. Debounce: composed with
the hold-off it fixes churn but keeps 208px stale geometry and the full
~1,975ms tail, and needs a vendored `components/ui/` edit or a forked
container; that need is named here as a decision for the maintainer at
merge, and is not taken. Shared settle: flip delta measured 0ms on every
toggle, so synchronisation has nothing to synchronise. The composition
of (a)+(b) is inferred from the two separately measured builds (freeze
with re-enable keeps the tail; no-re-enable at full churn has no tail);
the fix ticket's own measurement against the budgets below is what proves
the composition. Reduced-motion handling from #642 is untouched either
way.

**Numeric budgets for the fix ticket** (both-visible condition as above:
headed, 1440×1600, both chart boxes in viewport, ≥5 toggles per direction,
medians unless stated):

- Post-settle path changes: **≤1 per chart** (the single frozen-release
  render) after t0+300ms, **0 after t0+600ms**, and last path change
  **≤600ms** per chart — against today's 2 per chart at ~480ms and
  ~1,980ms. No flip rewrite, no animation-end rewrite.
- Chart mutations: **≤250 total** (both charts) per toggle in the
  transition window — against today's ~2,050–2,190 (freeze measured 154).
- Frame gaps in the transition window: median max gap **≤20ms**, median
  **0 frames >34ms**, **0 frames >50ms** on any toggle, **0 long tasks**
  — against today's ~30ms median max gap (freeze measured ~10ms).
- Resize renders per chart: **≤3** (freeze measured 3, including release).
- Container-vs-SVG mismatch: **≤40px** transient (today's ≤35px; the
  208px debounce staleness is the rejected bound).

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers
HOME_SIDEBAR_TOGGLE_PROFILE=1 HOME_SIDEBAR_TOGGLE_PROFILE_OUT=<out>.ndjson \
  PLAYWRIGHT_PORT=3131 pnpm --filter @zk-sats/web exec playwright test \
  playwright/home-sidebar-toggle.spec.ts --workers=1 --headed --reporter=list
```

Without the env flag the probe spec skips, so the suite is unchanged. The
A/B builds in this note were temporary local edits — animation forced off
in the hook; `debounce={200}` in the vendored container; the freeze
prototype in the hook — each built, run, and reverted; none is in the
landed diff, which contains only this note and the probe extension
(per-chart metrics, both-visible seeding/viewport, 3,000ms window).

## What this note is not

It is not a frame-drop reproduction on slower hardware: on this host no
condition dropped a frame past 50ms or fired a long task, so the flake
here is characterised as post-settle pops plus standing churn cost, and
the churn's frame cost on a slower or 60Hz machine is inferred from the
mutation counts, not measured. Headed timings are this machine's (120Hz);
the cause split (re-enable rewrites vs per-step renders) is the portable
part. It claims nothing about non-Home pages, the mobile (`Sheet`)
sidebar, or window-resize bursts beyond the same hook seeing them.
