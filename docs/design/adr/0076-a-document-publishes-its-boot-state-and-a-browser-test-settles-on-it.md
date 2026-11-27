# ADR-0076: A document publishes its boot state and a browser test settles on it

- Status: Accepted
- Date: 2026-11-26
- Issues: #469
- Answers: ADR-0017 (nothing in `apps/web/src` switches a behaviour for a test)
- Carries: ADR-0061 (a demo seed that has not settled in four seconds says so),
  ADR-0074 (a mock worker that has not started in four seconds says so)
- Supersedes: none

## Context

Both gates in `apps/web/src/app/layout.tsx` — `MockProvider` outside the app and
`LocalStoreProvider` inside it — render nothing while they are booting. ADR-0061
and ADR-0074 each added a `stalled` state and an alert beside `failed`, and each
returns `null` while `starting`, so "the app has not booted" and "the app is
ready and this screen renders no alert" are the same DOM.

That is enough for a person watching the page and not enough for a browser test.
`apps/web/playwright/evidence/440-activity-reload.md` kept the trace of the
mechanism the five red notes under that directory share: a case's third
`page.reload()` was issued 60 ms after `page.goto("/activity")` resolved into a
document whose `mockServiceWorker.js` had not been fetched, was cancelled as
`net::ERR_ABORTED` before dispatch, and was re-issued 8 ms later. `page.goto()`
resolves on `load`, which is earlier than either gate's `ready`, so a case that
navigates and then acts can act in the window before the app exists. Two
readiness observations were tried at the call sites — one per route, one per
inducer — and each is knowledge of a screen that a test should not have to hold.

The gates nest, and a gate renders no children until it settles, so a document
whose outer gate is `ready` and inner gate is `starting` is not settled either.
A signal that a single element publishes can therefore say "still booting" only
if the unsettled state is on the page.

## Decision

**Every document the app owns publishes its boot state as one
`data-gate-state` attribute, and a browser test settles on that attribute and
nothing else.**

- **One shared gate carries the render.** `apps/web/src/components/state-gate.tsx`
  takes the current state and the alerts a provider maps to test ids, copy keys
  and tones, and renders exactly one element —
  `<div data-gate-state={state} className="contents">` — around the state's
  render: no children while `starting`, one `StateAlert` for a state that has an
  alert, the children when `ready`. It holds no timer, effect or state of its
  own; `MockProvider` and `LocalStoreProvider` keep their own machines,
  `MOCK_WORKER_STALL_MS` and `DEMO_SEED_STALL_MS`, message keys and test ids, and
  render through it. `className="contents"` keeps the wrapper out of the layout,
  so the attribute costs no box.
- **The vocabulary is the providers', unchanged.** `starting`, `ready`, `stalled`
  and `failed` are exactly ADR-0061's and ADR-0074's states; this record adds no
  state, timeout, message key, alert or copy, and `apps/web/messages/en.json` does
  not change.
- **`starting` is published, not omitted.** A gate in `starting` renders the
  attribute and no children. Omitting the element would make an outer `ready`
  around an inner `starting` indistinguishable from a settled document, because
  the inner gate would not exist yet.
- **`stalled` and `failed` are settled.** A document that named a stall or a
  failure has left `starting`, and its answer is the alert; a case whose subject
  is that alert may proceed to assert it.
- **One helper is the only binder.** `apps/web/playwright/settle.ts` exports
  `gotoSettled(page, url)` and `reloadSettled(page)`. Each issues the navigation,
  keeps `page.goto`'s and `page.reload`'s `Response | null` (so `smoke.spec.ts`
  keeps reading `response?.ok()`), and resolves once at least one
  `[data-gate-state]` is rendered and none reads `starting`. It takes no timeout
  and no per-route observable, calls no `waitForTimeout`, and knows no route; a
  document that never settles fails its case through Playwright's own budget
  rather than passing it in a hand-picked window.
- **A check holds the rule, and its allowlist is two names.**
  `scripts/check-navigations.mjs` reads every `apps/web/playwright/**/*.ts` and
  refuses a raw `page.goto(` or `page.reload(` outside
  `apps/web/playwright/settle.ts` and `apps/web/playwright/csp.spec.ts`. `csp`
  keeps its raw navigations because its cases claim response headers and one
  loads a document the app does not own, so no gate of this app is on it. It runs
  in `pnpm lint` under `CONTRIBUTING.md` §8.4 and §9.1.
- **A seeded stored series is written after the document's own read.** A case
  whose fixture is a stored price series writes it only once the page has read
  the series for itself: `apps/web/src/hooks/use-price-series.ts` saves what it
  fetched inside the query that renders the card, so a row written under an
  in-flight read is the row the read's own save replaces. `seedLedgerRows`
  therefore waits for `price-spot` before it puts `prices`, and only a caller
  that seeds one pays the wait. The ordering belongs to that seed helper; the
  settle helper keeps no route and no data knowledge.
- **This is not a test switch.** ADR-0017 refuses a `process.env`, `NODE_ENV` or
  flag that changes behaviour for a test, and this adds none: the attribute
  publishes state the app already holds, every environment renders it, and the
  render, the timers, the alerts and the copy are the same in a production build
  as under Playwright. No code path reads the attribute; only a test does.
- **ADR-0061 and ADR-0074 are carried, not superseded.** Their states, waits,
  alerts, test ids and copy stand exactly; only the render they duplicate moves
  into one component. The log is append-only and neither record's bytes change.

## Consequences

- **The gate is one module with its own unit case.**
  `apps/web/src/components/state-gate.tsx` carries `GateState`, `GateAlert` and
  the render; `apps/web/src/components/state-gate.test.tsx` exercises all four
  states and asserts the attribute's value in each, the empty `starting` wrapper,
  one `role="alert"` with its test id and copy, and the children on `ready`.
  `mock-provider.test.tsx` and `local-store-provider.test.tsx` gained an attribute
  assertion on a `starting`, a `ready` and a `stalled` render, so the fold is
  pinned where a provider changes.
- **The helper is the suite's one navigation binder.**
  `apps/web/playwright/settle.ts` is imported by relative path, as every other
  `playwright/*.ts` helper is; every `page.goto(` and `page.reload(` in fifteen
  of the sixteen spec files and in `apps/web/playwright/ledger-helpers.ts` (the
  two inside `seedLedgerRows`) goes through it. `csp.spec.ts` is the sixteenth
  and keeps its raw navigations by name, for the reason the decision above
  states. `portfolio.spec.ts`'s private `seedLedger` delegates to
  `seedLedgerRows`, so it issues none of its own; the check reads whole files
  regardless. A reader can run `node scripts/check-navigations.mjs` and read one
  line: the count of files swept, or one
  `navigations: <file>:<line> issues <call>` line per site.
- **The check is pinned by its own tests, and named in the strategy.**
  `scripts/check-navigations.test.mjs` accepts both allowlisted names and refuses
  a raw call in a spec file, in a `playwright/*.ts` helper and where the
  `Response` is read; it accepts a call named only in a line or block comment,
  refuses a call whose URL carries `//` (so comment blanking cannot hide code),
  and refuses a third file, so the allowlist cannot grow silently.
  `pnpm test:scripts` runs that file. `docs/agents/test-strategy.md`'s oracle
  table carries the row: what the check sees, and that it is blind to a
  navigation issued by a click, a document the app does not own, and whether the
  state a case waits on is the right one.
- **The three cases the ticket named move what they wait on and nothing else.**
  `apps/web/playwright/mock.spec.ts`'s stalled-seed case and health case, and
  `apps/web/playwright/activity.spec.ts`'s note/counterparty case, keep every
  assertion and inducer — `test.describe.configure({ retries: 0 })`, the 2 000 ms
  `ServiceWorkerContainer.register` delay, the `IDBFactory.open` stub,
  `waitForStoredEventText` — and only their navigations go through the helper.
  `pnpm --filter @zk-sats/web exec playwright test playwright/mock.spec.ts -g
  "says the demo data is not loaded yet instead of rendering nothing"
  --repeat-each=20 --reporter=json` exercises the strongest of them.
- **A seeded series is pinned by the case that reads it.**
  `apps/web/playwright/portfolio.spec.ts`'s C10 seeds a stored series and loads
  `/?priceError=1`, and
  `pnpm --filter @zk-sats/web exec playwright test
  playwright/portfolio.spec.ts -g "C10" --repeat-each=20` exercises it. Before
  `seedLedgerRows` waited for `price-spot`, the case's value read the seeded
  series' head as `$750.00` in one run and the mock's fetched series as
  `$922.50` in another, because the app's own first-load save replaced the
  seeded row; the wait puts the seed after that read, so the row the case
  asserts is the row the seed wrote. A reader re-takes that failure by deleting
  the `price-spot` wait from `seedLedgerRows`.
- **A reader runs it.** `pnpm --filter @zk-sats/web test:unit` runs the gate's
  unit case, `pnpm check:navigations` runs the check alone,
  `pnpm --filter @zk-sats/web test:integration` runs the browser suite and
  `pnpm verify` runs lint, typecheck, the unit suite and the build over the tree.
- **What it accepts is named.** A document that never settles now fails its case
  at Playwright's 30 s test timeout instead of passing quietly, and every
  navigation waits for the demo seed and the worker before the case acts, which
  is the wait the case needs and not one it can choose. A route the app does not
  own — `csp.spec.ts`'s loopback document — is out of scope by name rather than
  by a hook in the helper.
- **No schema version, stored shape, route, backup member or flag changes.** The
  attribute lives in the DOM, the helper in the test suite; nothing is persisted
  and `apps/web/src/lib/db` is untouched.
