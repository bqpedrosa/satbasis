# ADR-0118: A resized chart stays static until the next data change, and its wrapper freezes during the burst

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-15
- Issues: #646
- Reads: ADR-0117 (the record this record supersedes in named clauses),
  `apps/web/playwright/evidence/644-home-sidebar-toggle-residual.md` (#644's
  measurement and recommendation), and
  `apps/web/playwright/evidence/646-home-sidebar-toggle.md` (the composed
  change re-measured against #644's budgets, the evidence for the numbers
  below)
- Answers/adds to: #644's recommendation — compose (a) no settle-timer
  re-enable with (b) a wrapper freeze — proved as a composition by the #646
  probe run. ADR-0117 Decisions 1–2 and its untaken shell branch stand; its
  bytes are unedited.

## Context

ADR-0117 held chart animation off while a chart resizes and turned it back
on after a 250ms settle. #644 measured the residual that left: toggling the
Home sidebar produced two post-settle rewrites per chart — one at the settle
flip (~467–501ms) and one at the end of the animation the flip restarted
(~1,968–2,023ms) — plus the per-step `ResponsiveContainer` re-render churn
inside the 200ms transition (~2,050–2,190 mutations per toggle), deliberately
untouched by ADR-0117. #644 measured the two halves of its fix on separate
temporary builds (no-re-enable at full churn: 0 post-settle changes; freeze
with the settle re-enable kept: churn gone, tail later). This record adopts
the composition, now measured as one build.

## Decision

1. **No settle re-enable: a resized chart stays static until its next data
   change.** This supersedes ADR-0117 Decision 3's settle-return clause —
   "returns after a 250 ms settle", expiry of `CHART_ANIMATION_SETTLE_MS`
   turning the flag back on — by name. The 250ms timer and its constant go.
   The flag turns off on the first resize entry of a burst and stays off
   however long the clock advances; it becomes active again only on mount
   (the seeding entry still does not suppress it) or on a data change. Each
   chart passes its `points`, `range` and `currency` to `useChartAnimation`
   as the data-change signal, compared per field (not the derived
   downsampled `data`): `points` by content — length and each point's
   fields, so the fresh array each card's range view builds on a render
   with unchanged content is not a data change — and each card memoises
   its range view on its inputs so the signal is stable in the real
   wiring besides; a re-render carrying an unchanged signal does not
   re-enable. ADR-0117 Decision 3's retained half stands: off while
   resizing, on at mount, so mount and data-change animation are kept.
2. **The wrapper freezes at its pre-burst width during a burst and releases
   once.** This supersedes ADR-0117's Consequences trade-off clause — "the
   per-step resize re-render churn inside the 200 ms transition window is
   untouched" — and its Non-goals churn bullet ("Reducing the in-window
   resize re-render churn … a debounce composed with the hold-off would be
   a new decision on new measurement") by name and clause: #644's
   measurement is that new measurement, and the mechanism taken is the
   freeze, not a debounce. On the first non-seeding entry of a burst the
   wrapper div's width is pinned, synchronously in the observer callback,
   to its pre-burst (last seeded/settled) width — width only, height
   unpinned — so the inner `ResponsiveContainer` stops re-rendering per
   resize step. Pinning through the DOM node rather than React state is
   measured, not stylistic: the React-state pin still rendered the first
   intermediate step (422–454 mutations, a 208px mismatch frame at release
   in the #646 run's first build), where the synchronous pin lands at the
   prototype floor (146 mutations; evidence note above).
   **The release is keyed to burst end, not to a fixed delay from burst
   start:** while frozen, the hook also observes the wrapper's parent and
   restarts a 250ms quiet timer on every parent entry; the release fires
   once, per burst, when the parent has been quiet for 250ms — longer than
   the 200ms transition itself, so a mid-transition pause on a slower
   machine cannot release early. The release entry is consumed one-shot
   (the pin-stuck failure #644 measured): it updates the seeded size without
   re-freezing and without re-enabling animation, and a later separate
   burst freezes again at its own pre-burst width. When the parent width at
   release equals the seeded parent width, no release entry will arrive, so
   none is expected. A burst beginning before any seed entry does not freeze.
3. **Reduced motion stands as ADR-0117 Decision 2 decided it:** read
   synchronously at mount, always off, mid-session changes untracked. The
   freeze is resize handling and is not gated on the motion preference.
   ADR-0117 Decision 1 stands: one shared hook in
   `apps/web/src/components/chart-animation.tsx`, both charts composed
   around the vendored `ChartContainer`, no `components/ui/` edit, no shell
   change (§7.2, §5.3).

## What stands, by name

- ADR-0117 Decisions 1–2, and its retained half of Decision 3 (off while
  resizing, active on mount).
- #641's and ADR-0117's branch decision: the chart wrapper, not the shell.
  No sidebar transition, shell composition or sidebar-toggle wiring changes.
- The vendored `components/ui` primitives untouched, including
  `ChartContainer`'s unexported context.

## Rejected alternatives

- **Pinning the wrapper width through React state** — built first in this
  change and measured worse: 422–454 mutations per toggle and a 208px
  container-vs-SVG mismatch frame at release, against 146 and ≤17.4px
  in-window for the synchronous DOM pin (evidence note above). The state
  pin lands a commit after the first resize step, so the intermediate
  `ResponsiveContainer` render it exists to prevent still happens.
- **Releasing on a fixed delay from burst start** (the #644 prototype's
  400ms) — superseded as the release keying: a burst that ends early or
  late would release mid-burst or long after it. The quiet period restarts
  on every parent entry, so the release keys to the burst ending; the delay
  is the quiet evidence, not the trigger.
- **`ResponsiveContainer`'s `debounce`** — as ADR-0117 rejected it and #644
  re-measured: needs a vendored edit or a fork (§7.2), leaves the SVG
  208px stale through the window, and composed with the hold-off it kept
  the settle tail this record removes.
- **A shared/synchronised settle across the two charts** — #644 measured a
  0ms flip delta on 40/40 toggles; there is nothing to synchronise, and
  with no settle flip there is no flip to synchronise.
- **Dropping mount/data-change animation entirely** — refused as in
  ADR-0117: the flag is on at mount and returns on a data change.

## Consequences

- **The composition, measured on the fixed build** (both-visible condition,
  headed, 5 toggles per direction, medians; evidence note named above):
  1 path change per chart per toggle — the single release render at
  ~489ms — 0 after t0+600ms, last change ≤497ms in both directions, against
  today's 2 per chart at ~480ms and ~1,980ms; 146 mutations per toggle
  against ~2,050–2,190; median max frame gap 10.5–12.3ms with 0 frames
  >34ms and 0 long tasks; ≤3 resize renders per chart. The trade-off taken
  is stated with it: the frozen chart lags the settled layout by up to the
  full 208px sidebar delta until its single release render (~489ms), and
  the probe's mismatch observable (t0…t0+400ms) does not see the release
  frame — ≤17.4px in-window is the whole-chart-frozen reading, as #644's
  footnote recorded for its prototype.
- **The unit seam is held by** `apps/web/src/components/chart-animation.test.tsx`:
  "stays inactive after the settle until a data change" (inactive however
  far past the old settle the clock advances),
  "becomes active again on a points, range or currency change, and not on an
  unchanged re-render", "does not re-enable on a fresh points array carrying
  unchanged point content", and "freezes at the pre-burst width during a burst
  and releases once to the settled size without re-freezing on the release
  entry", driven by its controllable `ResizeObserver`/`matchMedia` stubs;
  the mount-active and reduced-motion cases stand from ADR-0117.
- **The scenario is held by**
  `apps/web/playwright/home-sidebar-charts.spec.ts`'s "toggling the sidebar
  on Home settles both charts without replay" and "both charts are settled
  and static under reduced motion", passing unmodified.
- **The measurement instrument and its evidence are**
  `apps/web/playwright/home-sidebar-toggle.spec.ts` (env-gated as #641 left
  it), `apps/web/playwright/evidence/644-home-sidebar-toggle-residual.md`
  for the baseline and the separate halves, and
  `apps/web/playwright/evidence/646-home-sidebar-toggle.md` for this
  composition's run.
- **No accepted record is edited**, ADR-0117's bytes stand, and nothing is
  stored: no schema, store or persisted shape changes, and no file under
  `components/ui/` changes.

## Non-goals

- **Tracking a mid-session `prefers-reduced-motion` change** — mount-read
  stands, as ADR-0117 decided.
- **Reduced-motion treatment of the sidebar or page motion** — outside the
  chart wrapper, as ADR-0117 decided.
- **Shell/transition changes, a `ResponsiveContainer` debounce or forked
  container, and a shared settle** — settled against by ADR-0117 and #644,
  carried here.
- **Mobile (`Sheet`) sidebar behaviour and non-Home pages** — out of scope;
  the hook's burst handling is generic, but no criterion is stated for those
  surfaces, and a later change owns them if measurement ever indicts them.
- **New chart types or a Home redesign** — #640's out of scope, carried.
