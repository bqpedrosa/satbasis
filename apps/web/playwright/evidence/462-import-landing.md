# #462 — what the three import cases waited for, and what they wait for now

Ticket findings: `apps/web/playwright/sources.spec.ts`'s "keeps the import action
in view with eight statements chosen" red once in nine full-suite runs with
`sources-import-report` not found inside Playwright's default `5 000 ms`
expectation, the long-rejected-row case red on one gate run (the body files it
twice), and the every-intake-kind case recorded as able to miss the same report
under parallel load. The gate keeps no report of a red run (#390, out of scope),
so this note records the observable each case now synchronises on and the repeated
run that measures them.

## The window these cases opened at

The import report, at `gotoSettled`.

Each case navigates through `settle.ts` (ADR-0076), so the document is past its
boot gate when the first expectation runs. What the document is not past is the
import itself: `strike-csv-submit` (or `coinbase-csv-submit`) starts a statement
import that writes the file's rows into the ledger and the statements store, and
the dialog renders `sources-import-report` once that write resolves. The case's
`await expect(page.getByTestId("sources-import-report")).toBeVisible()` therefore
opened its `5 000 ms` window on the click, and had to hold the write, the store's
commit, the re-render and the report's own mount. Under a full suite's load that
was the whole budget, and the first assertion after it shared it.

## The observable each case now synchronises on

The rows the import writes, read out of IndexedDB through
`waitForStoredRows` (`apps/web/playwright/ledger-helpers.ts`), which is
`page.waitForFunction` over one `indexedDB.open("zk-sats")` — the wait `settle.ts`
already uses, whose budget is the readiness budget and not an expectation's.

| Case | Store | The wait |
| --- | --- | --- |
| keeps a long rejected row inside the dialog | `statements` | a row whose `fileName` is `statement.csv` |
| persists a source of every intake kind across a reload | `sources`, then `statements` twice | a row whose `label` is `Strike live`; a row whose `fileName` is `strike-h1.csv`; a row whose `fileName` is `coinbase-transactions.csv` |
| keeps the import action in view with eight statements chosen | `statements` | at least `8` rows, one per chosen file |

No expectation in the file gained a `timeout`, and no existing assertion moved or
weakened: the report, `.toContainText` and `toBeInViewport` assertions all still
open at Playwright's default. `importStatement`'s own helper budget is untouched.
Nothing in `apps/web/src` switches a behaviour for a test (ADR-0017); the store the
waiter reads is the store the import already writes.

## The measurement

Targeted, with `CI` unset so the config's `retries` is 0 and a repetition that
fails is `unexpected` rather than `flaky`:

```bash
PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test \
  playwright/sources.spec.ts playwright/portfolio.spec.ts playwright/wallet-history.spec.ts \
  -g "keeps a long rejected row|persists a source of every intake kind|keeps the import action in view with eight statements|names a missing backup|lists the history's received and spent movements" \
  --repeat-each=10 --workers=6 --reporter=json
```

One run, `--repeat-each=10`, six workers: `expected: 50, unexpected: 0, flaky: 0`
in `118 086 ms`. The three cases in this file, ten repetitions each, in
milliseconds of the case's own duration:

| Case | min | median | max |
| --- | --- | --- | --- |
| keeps a long rejected row inside the dialog | 2 162 | 3 172 | 5 751 |
| persists a source of every intake kind across a reload | 7 242 | 10 005 | 12 235 |
| keeps the import action in view with eight statements chosen | 1 939 | 2 993 | 6 482 |

Two of the three maxima sit above the `5 000 ms` default, which is a ceiling on one
expectation and not on a case: every assertion in these cases still opens at it.
The every-intake-kind case is one test of six steps — two statement imports, a key,
a wallet scan and a reload — so its duration is not one expectation's budget; every
expectation in it opens at the `5 000 ms` default, and its only ceiling is
Playwright's own `30 000 ms` test budget, which neither the config nor a call site
here overrides, so its `12 235 ms` max sits inside it. Millisecond figures are the
JSON reporter's `result.duration`.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers
bash scripts/factory-verify.sh
```

The script's integration gate is the same command as the probe above without
`-g` and `--repeat-each`, and it prints `PASS integration` when the suite is green.

## What this note is not

It is not a kept report of a red run (#390). It claims nothing about any other
Playwright case, and the durations above are this machine's, under six workers —
the shape `apps/web/playwright/evidence/448-health-case.md` records, not a promise
about CI's single-worker run.
