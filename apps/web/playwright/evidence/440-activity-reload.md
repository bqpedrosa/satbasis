# #440 — which reload aborted, and why the case no longer issues it

The ticket's finding: `apps/web/playwright/activity.spec.ts`'s "deletes an entry
and then removes the emptied account" was red twice in seven full-suite runs of
one tree at `35feb6c`, on

```text
Error: page.reload: net::ERR_ABORTED; maybe frame was detached?
Call log:
  - waiting for navigation until "load"
```

with three candidates — the reload after the delete, the reload after the emptied
source is removed, and the `/activity` reload — and no run that separated them.
`scripts/factory-verify.sh` deletes the Playwright JSON report when it prints a
signature (#390), so the report of the red the ticket quotes is gone. This note
records which of the three it is, what cancelled the navigation, and what the case
does instead.

## The reload that aborts

The third one: `page.goto("/activity")` at `activity.spec.ts:413` followed
immediately by `page.reload()` — the pair that used to sit at `:413`–`:414` and
was the only navigation in the case issued into a document that was still
starting.

Reproduced under `--repeat-each` on one case, with the trace kept:

```bash
PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test \
  -g "deletes an entry and then removes the emptied account" --repeat-each=20 \
  --reporter=json --trace=retain-on-failure
```

One of the twenty repetitions was `unexpected: 1`, and the trace's own API list
names the step: the three reloads are called at monotonic `50 712`, `52 193` and
`52 691`, and the one that throws is the third — it ends at `52 742` with no
response, while the two before it end in a `<Response>`.

The lag is the difference between them. The delete's reload is issued `1.66 s`
after its `goto("/activity")` resolved and the removal's `1.09 s` after its
`goto("/sources")`; the third is issued `60 ms` after the `goto("/activity")` at
`52 486`–`52 631` returned, inside the new document's own boot. The trace shows
that document never started its mock worker before the reload was issued: the
`mockServiceWorker.js` fetches it records fall at `47 695`, `49 514` and `51 376`
— after the first, third and fifth documents — and there is none for the document
loaded at `52 530`.

The red run's JSON report and its trace were kept by hand rather than through the
gate, which deletes both when it prints a signature (#390); they are not
committed, and every figure below is read from them. The command above
reproduces the report from a fresh checkout.

## What cancels it

The navigation never reached the server, and the browser re-issued it 8 ms later
without the page.

In the same trace, `1-trace.network` holds these two document snapshots for
`http://localhost:3111/activity`:

| started | status | headers | timing |
| --- | --- | --- | --- |
| `22:41:19.092Z` | `-1`, `net::ERR_ABORTED` | `Referer`, `Upgrade-Insecure-Requests`, the UA and `sec-ch-ua*` only | `send: -1`, `wait: -1`, no `serverIPAddress` |
| `22:41:19.100Z` | `200` | as above plus `Accept`, `Cache-Control: max-age=0`, `Sec-Fetch-Dest: document`, `Sec-Fetch-Mode: navigate`, `Sec-Fetch-Site: same-origin` | `wait: 44.595`, `receive: 7.57` |

The first carries none of the headers a document navigation carries, never left
the renderer, and is cancelled before dispatch; the second carries a reload's own
headers (`Cache-Control: max-age=0`) and commits. Every other document request in
the trace — the seven before this pair, four navigations and three reloads — has
the second row's shape, so the aborted request is not a navigation the browser
made on the case's behalf in the ordinary way: it is the attempt that the
reload's own navigation made first, abandoned and re-issued.

Nothing in the page starts that second navigation. `Location.prototype.reload` was
wrapped from every document's start in a probe that runs the same sequence, and
the wrapper reports itself installed: across 45 repetitions (15 each of
`goto`→`reload`, `goto`→`serviceWorker.ready`→`reload`, and `goto` alone) and 9 of
10 repetitions of the case, it records **no** call. So neither the app nor msw's
client nor Next's router calls `location.reload()` here; `apps/web/src` has no
`location.reload` and no `location.assign`/`replace` either (`grep -rn
"location.reload\|window.location" apps/web/src` finds only `mocks/handlers.ts`'s
`window.location.search` read).

What the page cannot do is hold the navigation. The document the reload was issued
from was already controlled by the mock worker (the probe records a controller at
document start in six of the case's eight documents, and
`navigator.serviceWorker.ready` was resolved from the earlier documents), so a
readiness wait before the reload returns at once and leaves the navigation in the
same window; and the cancel happens inside the renderer, where no page-level poll
can reach. The one observable that would move it is the new document's worker
start, which the page cannot see before the document it is issued into exists.

## What the case no longer issues

The reload. It repeated a document the case had just loaded: `page.goto("/activity")`
at `:413` is a hard navigation to the same URL, and the case's claim — a fresh
document after the emptied account was removed shows no `activity-row` — is the
same on either. So `:414`'s `await page.reload()` is removed and the assertion at
`:414` now follows the visit, which is the one shape the evidence supports:

- **the store is not the gap.** The delete's own mutation resolves after
  `deleteEvents` commits (`apps/web/src/lib/db/ledger-mutations.ts:240` →
  `use-delete-ledger-event.ts`'s `onSuccess` invalidates only then), so
  `toHaveCount(0)` at `:395` is already a post-commit reading, and a store wait
  before any reload would prove what the assertions above it prove. `448`'s
  `waitForStoredEventText` shape stays where it is used, in the note/counterparty
  case.
- **nothing is bought with time.** `apps/web/playwright.config.ts:10` is still
  `retries: process.env.CI ? 2 : 0`, the config still declares no `expect.timeout`,
  and no assertion in the case carries a `timeout`.
- **the claims are unchanged.** After the delete, a fresh document shows no
  `activity-row` and `activity-empty` (`:395`–`:399`); after the removal, a fresh
  document shows no `Solo Strike` (`:408`–`:411`); `/activity` shows no row
  (`:413`–`:414`). What is gone is the second fresh document for the third claim.

## The measurement

`CI` unset throughout, so `retries` is 0 and a failed repetition is `unexpected`.

| Instrument | Reload present | Reload dropped |
| --- | --- | --- |
| the ticket's own full-suite runs at `35feb6c` | 2 red in 7 | — |
| full suite, this tree (`030c9e2`), 9 runs | 0 red on this case; 2 red on other cases | — |
| `--repeat-each=20`, this case | `unexpected: 1` (`ERR_ABORTED`, trace above) | `unexpected: 0`, `expected: 20` |

The nine full-suite runs are the ticket's lifecycle and did not reproduce this
case's red at all; the two that did red named `sources.spec.ts`'s "keeps the import
action in view with eight statements chosen" (`sources-import-report` not visible)
and `mock.spec.ts`'s "renders health data served by the MSW handler"
(`health-status` text), both filed as findings and neither reachable from this
case's diff. The repetitions are the instrument that reproduces it:
`docs/agents/test-strategy.md` has a case-level flake measured with
`--repeat-each`, and this is the case it measures.

Three inductions were tried and are recorded so a later reader does not repeat
them. Each held one candidate gap from the page, the shape `441-stalled-seed.md`
and `slow-clear.ts` use:

| Induction | Result |
| --- | --- |
| `ServiceWorkerContainer.prototype.register` resolved 2 000 ms late (`441`'s shape) | 2 of 10 red, and both on the assertion after the reload (`activity-table` not visible) — the delayed boot, not the abort |
| the worker unregistered at every `pagehide` | 10 of 10 green — the cancel is not the unregistration |
| `goto`→`reload` with nothing in between, all three shapes | 45 of 45 green — the lag alone does not red it |

A 60-repetition run of the case with the reload dropped reported `unexpected: 7`,
every one of them a `30 s` test timeout or `portfolio-empty` missing inside
`seedLedgerRows` — sixty contexts on one machine, not this failure. The count is
recorded here so the `20` above is not read as the most repetitions the case
survives.

## The ten separate runs

`--repeat-each` repeats a case inside one server's lifetime; the suite-level claim
is what separate runs make, so each invocation below started and stopped its own
server on 3111 (`apps/web/playwright.config.ts` sets `reuseExistingServer` to
`!process.env.CI`, so a listener already there would be the warm lifecycle).

```bash
PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test --reporter=json
```

| Run | expected | unexpected | flaky | duration |
| --- | --- | --- | --- | --- |
| 1 | 96 | 0 | 0 | 145 s |
| 2 | 96 | 0 | 0 | 124 s |
| 3 | 96 | 0 | 0 | 123 s |
| 4 | 96 | 0 | 0 | 117 s |
| 5 | 96 | 0 | 0 | 114 s |
| 6 | 96 | 0 | 0 | 104 s |
| 7 | 96 | 0 | 0 | 112 s |
| 8 | 96 | 0 | 0 | 98 s |
| 9 | 96 | 0 | 0 | 100 s |
| 10 | 96 | 0 | 0 | 103 s |

The same `expected` every run, `unexpected: 0` every run, `flaky: 0` every run —
this case among the 96, and the two cases that red in the nine earlier runs of
the same tree did not red in any of these ten. The ticket's own table reports
`expected: 89`; this tree's suite is 96 cases.

## The gate's runs

The delivery's verification ran the suite four times on this tree. The gate
deletes the JSON report it reads a signature from (#390), so what is recorded
here is the signature each run printed and the measurements made by hand beside
it:

- The first printed one `FAIL`, `wallet-history.spec.ts::lists the history's
  received and spent movements and values the paired sats from the original
  acquisition`; the second printed `PASS integration` on the same bytes.
- The third printed six `FAIL` signatures from one full-suite run, every one of
  them an `activity.spec.ts` case and this change's own case among them. Run by
  hand on the same bytes, the suite reports `expected: 96, unexpected: 0` and
  its config metadata reports `actualWorkers: 6`, so the red is one wave's worth
  of workers rather than six independent case-level flakes; this change's case
  with the reload dropped reports `expected: 20, unexpected: 0` under
  `--repeat-each=20`.
- The fourth printed one `FAIL`:
  `sources.spec.ts::keeps a long rejected row inside the dialog`.

In the three full-suite runs made while answering that fourth run, that case's own
duration is `3 142`, `3 263` and `4 372` ms, and across twelve repetitions of
itself — `--repeat-each=12`, `unexpected: 0` — `1 855`–`4 448` ms, against
Playwright's `5 000` ms default for each expectation inside it. `#462` carries
the same class from this same file: "keeps the import action in view with eight
statements chosen" redded once in nine runs, on
`getByTestId('sources-import-report')` timing out at that default. No case is
reachable from this change's diff — it removes one `page.reload()` from
`activity.spec.ts` and adds this note, and Playwright gives every case its own
browser context, so no stored row, store or page is shared between them.

Three further full-suite runs on this tree after the gate's red printed
`expected: 96, unexpected: 0` each, on port 3111 with `retries: 0` and
`actualWorkers: 6`. The case is declared as a finding rather than repaired here:
the ticket's C4 rules a longer wait out as a synchronisation, and what a longer
wait would synchronise on here is the report the case already waits for.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers

PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test \
  -g "deletes an entry and then removes the emptied account" --repeat-each=20 \
  --reporter=json
bash scripts/factory-verify.sh
```

## What the change leaves as it was

Two of the criteria are about bytes this change does not touch, so they are quoted
here rather than left to a diff that cannot show them. In
`apps/web/playwright/activity.spec.ts` the case keeps both of its reloads and all
three assertions:

```ts
// :398-:399, after the delete
await page.reload();
await expect(page.getByTestId("activity-row")).toHaveCount(0);

// :410-:411, after the emptied account is removed
await page.reload();
await expect(page.getByText("Solo Strike")).toHaveCount(0);
```

And in `apps/web/playwright.config.ts`, unchanged:

```bash
sed -n '10p' apps/web/playwright.config.ts   # retries: process.env.CI ? 2 : 0
grep -n "expect" apps/web/playwright.config.ts   # no output, exit 1
```

The diff is one removed line, `:414`'s `await page.reload()`, and this note. No
`apps/web/src` file is touched, so ADR-0017's boundary holds by construction:
nothing switches a behaviour on for a test, and no `process.env`, `NODE_ENV` or
test flag is introduced.
