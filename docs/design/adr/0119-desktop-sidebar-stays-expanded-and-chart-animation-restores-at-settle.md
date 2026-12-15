# ADR-0119: The desktop sidebar stays expanded, and chart animation restores at settle

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-15
- Issues: #647
- Reads: ADR-0117 (the settle-return this record reinstates),
  ADR-0118 (the record this record supersedes in named clauses),
  `apps/web/playwright/evidence/641-home-sidebar-toggle.md` (#641's baseline
  measurement, landed `da0b411`),
  `apps/web/playwright/evidence/644-home-sidebar-toggle-residual.md` (#644's
  settle-flip residual and recommendation), and
  `apps/web/playwright/evidence/646-home-sidebar-toggle.md` (#646's
  measurement of the superseded freeze composition, cited as that build's
  measurement and not as this build's evidence)
- Answers/adds to: the maintainer's 2026-12-15 decision, after hand-testing
  demo variants, to disable user collapse of the sidebar on desktop.
  ADR-0117 Decisions 1–2 stand; ADR-0117's and ADR-0118's bytes are
  unedited.

## Context

Toggling the Home sidebar animates its width over 200 ms, so both Home chart
containers resize continuously during the transition. #641 measured that a
single resize replays the full ~1,500 ms Recharts area animation: 92 path
changes to ~1,750 ms per toggle, and suppressing the transition still left
92 changes ending ~1,582 ms — the lingering motion was the chart replay,
not the transition. ADR-0117 held animation off while resizing with a
250 ms settle-return. #644 measured the residual that left: two post-settle
rewrites per chart per toggle, one at the settle flip (~467–501 ms) and one
at the end of the animation the flip restarted (~1,968–2,023 ms), plus
~2,050–2,190 mutations per toggle from the per-step resize re-renders
inside the 200 ms transition. ADR-0118 composed no-re-enable with a wrapper
freeze and measured it (#646: 1 release render per chart per toggle at
~489 ms, 146 mutations); its own Consequences concede the frozen chart lags
the settled layout by up to the full 208 px sidebar delta until that
release render.

The maintainer rejected that feel and hand-tested demo variants on a
throwaway branch (since deleted; nothing from it is landed, and this change
is implemented fresh): fluid follow lagged per frame, a settle-once
`ResponsiveContainer` `debounce={200}` produced delay plus flick, and
memoized data with fluid follow still lagged — the remaining cost is
per-frame layout and SVG recompute during the 200 ms width transition.
Disabling desktop collapse was the variant approved on 2026-12-15. With no
desktop toggle, the sidebar-toggle resize source is gone and window resize
is the only remaining source, handled fluidly.

## Decision

1. **The desktop sidebar cannot be collapsed by any input, and mobile
   navigation is unchanged.** The sidebar header in
   `apps/web/src/components/app-sidebar.tsx` renders no toggle button (the
   brand and navigation links render as today), and `SidebarProvider` in
   `apps/web/src/app/(app)/layout.tsx` is controlled open (`open`), so the
   vendored provider's desktop branch — the header button's replacement and
   the `Ctrl/Cmd+B` shortcut — has no visible effect on desktop; accepting
   the shortcut silently doing nothing on desktop is part of this decision.
   Controlling `open` from the layout composes around the vendored
   primitive (§7.2): no file under `apps/web/src/components/ui/` changes.
   `collapsible` stays `"icon"` — `"none"` returns a plain div before the
   mobile `Sheet` branch in the vendored `Sidebar` and would break mobile
   navigation — and the `md:hidden` mobile header trigger still opens the
   nav `Sheet` through the provider's mobile branch, exactly as today.
   `Shell.toggleSidebar` copy stays, because that trigger still uses it.
   The 200 ms sidebar transition code becomes inert on desktop and stays.
   This supersedes ADR-0118's "no sidebar transition, shell composition or
   sidebar-toggle wiring changes" clause by name, to the extent of the
   desktop affordance; ADR-0117's branch decision for the chart animation
   itself (the wrapper hook, not a transition change) stands.
2. **`useChartAnimation` returns to restore-on-settle semantics, with no
   freeze.** This supersedes ADR-0118 Decision 1's no-settle-re-enable
   clause and Decision 2 (the synchronous wrapper-width freeze with
   parent-quiet release) by name and clause, and reinstates ADR-0117
   Decision 3's settle-return: the first `ResizeObserver` entry seeds only
   (mount animation retained), every later size change turns the flag off
   and restarts a 250 ms quiet settle timer (`CHART_ANIMATION_SETTLE_MS`),
   and expiry turns it back on with an unchanged signal — no
   points/range/currency change required. The hook never sets the wrapper
   div's inline width or height at any point, and the parent-observer
   pin/release machinery (seeded parent width, expected-release entry
   consumption) is gone. The observer disconnects and the timer clears on
   unmount and on ref detach. ADR-0118 Decision 1's signal content
   comparison stands: each chart passes `points`, `range` and `currency`,
   `points` compared by content (length and each point's fields), an
   unchanged-content re-render — including a fresh `points` array carrying
   identical fields — does not re-enable mid-resize, and a genuinely
   changed signal (points content, `range` or `currency`) (re)activates
   the flag. ADR-0117 Decision 2 stands as ADR-0118 Decision 3 carried
   it: a mount-read `prefers-reduced-motion: reduce` keeps the flag off at
   all times, settles included, and mid-session preference changes remain
   untracked. ADR-0117 Decision 1 stands: one shared hook in
   `apps/web/src/components/chart-animation.tsx`, both Home charts composed
   around the vendored `ChartContainer` (§5.3, §7.2).
3. **Both Home charts memoize their downsampled `data` on `points`.**
   `PriceChart` and `PortfolioValueChart` wrap the derived `data` in
   `useMemo` keyed on `points` only — `currency` and `range` do not enter
   the memo, because they do not affect the data — so a resize re-render
   reuses a stable `data` identity. This removes the derived-data churn
   from the resize path; it does not remove the per-frame layout and SVG
   recompute a fluid resize still costs, which the demo measured persisting
   under memoized data during a sidebar transition that no longer exists
   on desktop.

## What stands, by name

- ADR-0117 Decisions 1–2, and ADR-0118 Decision 1's signal content
  comparison clauses, as scoped above.
- The vendored `components/ui` primitives untouched, including
  `ChartContainer`'s unexported context and the sidebar provider's
  keyboard shortcut and mobile/desktop `toggleSidebar` branches.
- ADR-0117's and ADR-0118's bytes; supersession is by this record, per the
  ADR index's append-only rule.

## Rejected alternatives

- **Overlay sidebar, instant (transition-less) collapse, and a canvas
  chart library** — considered in #647's decision and not taken.
- **Fluid follow through the sidebar transition, with or without memoized
  data** — hand-tested in the demo and rejected on feel: per-frame lag,
  with memoized data still lagging because the cost is per-frame layout
  and SVG recompute during the 200 ms transition.
- **Settle-once `ResponsiveContainer` `debounce={200}`** — hand-tested in
  the demo as delay plus flick, and refused on measurement in ADR-0117 and
  #644 besides: reaching it needs a vendored edit or a fork (§7.2).
- **Keeping ADR-0118's freeze and no-re-enable** — measured well (#646)
  and rejected on feel: the frozen chart lags the settled layout by up to
  the full 208 px sidebar delta until its single release render, which is
  the trade-off the maintainer declined.

## Consequences

- **The sidebar-toggle resize source is gone on desktop.** The remaining
  resize source is window resize, handled fluidly under Decision 2 — which
  reinstates ADR-0117's settle-return and therefore its measured residual
  semantics (#644: a settle flip at ~480 ms restarting the animation to
  ~2,000 ms, ~2,100 mutations per sidebar toggle) for a window resize. No
  criterion or measurement yet indicts a window drag under this build; the
  scenario below holds that both charts settle to stable paths across a
  window resize, and a window-resize profiler is deferred below rather
  than claimed here. #646's numbers (1 release render per chart at ~489 ms,
  146 mutations) are the superseded composition's measurement, cited as
  such and not as this build's evidence; #641's 92-change/~1,750 ms
  baseline remains the authority for the replay this history answers.
- **The unit seams are held by**
  `apps/web/src/components/app-sidebar.test.tsx`'s "renders no toggle
  button in the sidebar header while brand and links still render" (the
  existing `app-sidebar-trigger.test.tsx` cases hold unchanged, the
  trigger itself being unmodified) and
  `apps/web/src/components/chart-animation.test.tsx`: active on mount,
  inactive during a resize with the wrapper's inline width and height
  empty throughout, active again after the 250 ms settle with the same
  signal, reactivation on a changed points/range/currency signal and not
  on an unchanged re-render or a fresh array carrying unchanged point
  content, and inactive at all times under reduced motion — driven by its
  controllable `ResizeObserver`/`matchMedia` stubs and fake timers.
- **The scenarios are held by**
  `apps/web/playwright/home-sidebar-charts.spec.ts`'s "resizing the window
  on Home settles both charts with the sidebar expanded" (a
  `page.setViewportSize` stimulus replacing the desktop toggle; the
  sidebar reads `data-state="expanded"` and no desktop toggle renders
  throughout) and "both charts are settled and static under reduced
  motion", navigating through `playwright/settle.ts` (§8.4); and by
  `apps/web/playwright/shell.spec.ts`'s "keeps the sidebar expanded on
  desktop with no toggle", which replaces the former collapse-to-icon-rail
  case and holds `Control+B` to no visible effect on desktop. The
  remaining shell route/navigation cases are untouched.
- **The env-gated probe is retired.** The `home-sidebar-toggle` probe
  was a sidebar-toggle measurement instrument whose stimulus this
  decision removes, so it is deleted in this change rather than left
  clicking a button that no longer renders; a
  window-resize profiler would be new measurement work, and the
  window-resize behaviour is held by the `home-sidebar-charts` scenario
  above. The evidence notes under `apps/web/playwright/evidence/` stand as
  the historical record of #641, #644 and #646.
- **No accepted record is edited, and nothing is stored:** no
  `components/ui/` edit, no sidebar-transition change beyond the removed
  desktop affordance, no `ResponsiveContainer` debounce or fork, and no
  schema, store, route or persisted shape change. This record is staged
  for the maintainer's approval on the diff and claims no acceptance
  beyond that staging.

## Non-goals

- **Overlay sidebar, instant collapse, and a canvas chart library** —
  considered and not taken in #647's decision.
- **Landing the deleted demo branch's commits as-is** — implemented fresh
  on master.
- **A window-resize profiling instrument replacing the retired probe** —
  if window-drag churn is ever indicted by measurement, that profiler is
  its own later change; this record's retirement of the toggle probe and
  this deferral are the disposition.
- **Tracking a mid-session `prefers-reduced-motion` change, or
  reduced-motion treatment of the sidebar** — mount-read stands, as
  ADR-0117 Decision 2 decided.
- **Editing ADR-0117's or ADR-0118's bytes** — supersession by a new
  record, per the ADR index's append-only/renumber rule.
- **Changing mobile (`Sheet`) navigation or non-Home surfaces** —
  unchanged by decision.
- **New chart types or a Home redesign** — #640's out of scope, carried.
