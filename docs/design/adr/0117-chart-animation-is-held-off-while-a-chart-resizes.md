# ADR-0117: Chart animation is held off while a chart resizes

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-15
- Issues: #642
- Reads: `apps/web/playwright/evidence/641-home-sidebar-toggle.md` (#641's
  measurement, landed `46531e7`), `CONTRIBUTING.md` §5.3 (component placement)
  and §7.2 (compose around vendored primitives, never edit them), ADR-0076
  (the settle seam the scenario navigates through)
- Answers/adds to: #640's three-state policy (on for mount/data change, off
  while resizing, never under reduced motion) and #641's recommendation of the
  chart-wrapper branch. No accepted record is edited; the shell branch #641
  named untaken stays untaken.

## Context

Toggling the Home sidebar animates its width over 200 ms, so both Home chart
containers resize continuously during the transition. #641 measured that a
single resize replays the full ~1,500 ms Recharts area animation: with the
transition intact the last path change lands ~1,750 ms after the toggle
(92 changes), and suppressing the transition still leaves 92 changes ending
~1,582 ms — the sidebar itself settles in its own 200 ms, and the lingering
motion after it is the chart replay, not the transition. With animation off
the path changes once per resize step (12) and stops at 200 ms. Recharts
ignores `prefers-reduced-motion`, so under that preference the replay
repeated almost exactly (~1,747 ms): any reduced-motion behaviour has to come
from our composition layer. Both Home charts hard-coded
`isAnimationActive={true}` on their `Area` inside the vendored
`ChartContainer`.

## Decision

1. **Both Home charts take their animation flag from one shared hook.**
   `useChartAnimation` in `apps/web/src/components/chart-animation.tsx`
   (§5.3's shared-components home) returns a callback `containerRef` and
   `isAnimationActive`; `PriceChart` and `PortfolioValueChart` attach the ref
   to a plain div wrapping their `ChartContainer` and pass the flag to their
   `Area`. Neither chart hard-codes `isAnimationActive={true}` any more. The
   vendored primitives under `apps/web/src/components/ui/` are composed
   around, never edited (§7.2), and no shell or sidebar composition changes.
2. **The flag is off under a reduced-motion preference.** The hook reads
   `matchMedia("(prefers-reduced-motion: reduce)")` synchronously on the
   first render (guarded for non-DOM rendering); when it matches, the flag
   is off from that first render and always off. A mid-session
   preference change is not tracked — nothing in #640 or #641 asks for it.
3. **The flag is off while the container resizes, and returns after a
   250 ms settle.** A `ResizeObserver` registered from the callback ref
   watches the wrapper div: the first entry only seeds the size (treating it
   as a resize would suppress the mount animation), every later size change
   turns the flag off and restarts the settle timer
   (`CHART_ANIMATION_SETTLE_MS = 250`, the value #641 measured), and expiry
   turns it back on. The observer disconnects and the timer clears on
   unmount. Outside any resize the flag is on, so mount and data-change
   animation are retained; only the resize window and reduced motion
   suppress it.

## What stands, by name

- #641's branch decision stands: the chart wrapper, not the shell. The
  sidebar's 200 ms transition is not indicted — suppressing it still left
  the full replay, and with animation held off the transition settles in its
  own 200 ms. No shell composition, transition or sidebar-toggle wiring
  changes.
- The vendored `components/ui` primitives stand untouched, including
  `ChartContainer`'s unexported context; the hook composes around the
  container exactly as §7.2 requires for behaviour the project owns.

## Rejected alternatives

- **A render-prop wrapper component supplying the flag** — tried first in
  this change and refused on measurement: suppression during the transition
  worked, but re-enabling after the settle restarted the animation (path
  changes resumed at ~500 ms and ran to ~2,100 ms; the #641 probe read a
  ~1,967 ms last change). Holding the policy state in each chart component
  through the shared hook — the form #641's prototype measured — does not
  restart it: re-enabling is one discrete path rewrite.
- **`ResponsiveContainer`'s `debounce`** — measured by #641 as the wrong
  mechanism (the vendored container does not expose it, so reaching it needs
  a vendored edit or a fork; the SVG sits 208 px stale through the window
  and the single late resize still replays to 1,951 ms) and barred by §7.2
  besides.
- **Changing the sidebar transition or shell composition** — the contingent
  branch, struck: suppressing the transition still left the full replay.
- **Dropping mount/data-change animation entirely** — refused: the flag is
  on outside any resize, so non-reduced-motion users keep mount and
  range/currency-change animation.

## Consequences

- **The cause, re-measured on the fixed build.** The #641 probe re-run
  against this change (`HOME_SIDEBAR_TOGGLE_PROFILE=1 PLAYWRIGHT_PORT=3123
  pnpm --filter @zk-sats/web exec playwright test
  playwright/home-sidebar-toggle.spec.ts --workers=1 --reporter=list`) reads
  in its baseline condition as mechanism 1's row: median 13 path changes,
  1 after settle, last change 483–502 ms, in both toggle directions
  (collapse median last change 501 ms, expand 484 ms), against the
  92-change/~1,750 ms baseline — and under emulated reduced motion, 12
  changes with the last at ~200 ms and none after settle. The trade-off
  taken is stated with it: the per-step resize re-render churn inside the
  200 ms transition window is untouched (median 1,478 chart mutations,
  the animation-off floor #641 measured at 1,474); this record removes the
  replay tail, not the in-window churn.
- **The unit seam is held by** `apps/web/src/components/chart-animation.test.tsx`:
  "is active on mount when motion is allowed", "is inactive while the
  container is resizing and active again after the settle debounce" and
  "is inactive under a reduced-motion preference", driven by its own
  controllable `ResizeObserver`/`matchMedia` stubs and fake timers.
- **The scenario is held by**
  `apps/web/playwright/home-sidebar-charts.spec.ts`'s "toggling the sidebar
  on Home settles both charts without replay" and "both charts are settled
  and static under reduced motion", navigating through
  `playwright/settle.ts` (§8.4).
- **The measurement instrument is** `apps/web/playwright/home-sidebar-toggle.spec.ts`
  (env-gated as #641 left it) and its evidence note
  `apps/web/playwright/evidence/641-home-sidebar-toggle.md`, which remains
  the authority for the baseline numbers this record cites.
- **No accepted record is edited**, and nothing is stored: no schema, store
  or persisted shape changes, and no file under `components/ui/` changes.

## Non-goals

- **Tracking a mid-session `prefers-reduced-motion` change** — the
  preference is read at mount; nothing in #640 or #641 asks for more.
- **Reducing the in-window resize re-render churn** — the 200 ms window's
  per-step renders are the accepted cost above; a debounce composed with
  the hold-off would be a new decision on new measurement.
- **Reduced-motion treatment of the sidebar or page motion** — outside the
  chart wrapper, the struck shell branch's treatment stays struck.
- **New chart types or a Home redesign** — #640's out of scope.
