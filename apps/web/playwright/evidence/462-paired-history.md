# #462 — what the paired-history case waited for, and what it waits for now

Ticket finding: `apps/web/playwright/wallet-history.spec.ts`'s "lists the
history's received and spent movements and values the paired sats from the
original acquisition" red once in fifteen full-suite runs. No report of the red
survives the gate (#390, out of scope), so this note records the observable the
case now synchronises on and the repeated run that measures it.

## The window the case opened at

`gotoSettled`, twice.

The case imports a statement, adds a wallet, then navigates to `/activity` and
asserts three movement rows, then to `/` and asserts the holdings card's figures.
After ADR-0076 each navigation is settled on `[data-gate-state]` — the document's
own boot — which is not the same instant as the ledger query (two events from the
statement, two from the wallet pass) or the portfolio queries having resolved.
Every expectation opened its `5 000 ms` window at `goto`, so the ledger read, the
pairing pass and the render all had to fit inside it.

## The observable the case now synchronises on

The document's own published state, through `page.waitForFunction` — the wait
`settle.ts` already uses, whose budget is the readiness budget and not an
expectation's:

- on `/activity`, `waitForActivityRows(page, 4)`: at least four
  `[data-testid="activity-row"]` elements are rendered and no
  `[data-testid="activity-loading"]` skeleton remains. Four is the count the
  arrange produces: the purchase and the send the statement carries, and the
  receipt and the spend the wallet pass adds — the three rows the case goes on to
  assert counts for, plus the purchase.
- on `/`, `waitForHoldings(page)`: `[data-testid="portfolio-holdings"]` is in the
  document. `PortfolioSection` renders `PortfolioCardSkeleton` while
  `usePortfolio` is pending and the card — with `portfolio-holdings`,
  `portfolio-cost-basis` and `portfolio-coverage` — only after it resolves.

No assertion changed, and none gained a `timeout`: the row counts, the rows' text
and the holdings' figures all still open at Playwright's default. Nothing in
`apps/web/src` switches a behaviour for a test (ADR-0017).

## The measurement

Targeted, with `CI` unset so `retries` is 0 and a failed repetition is
`unexpected` rather than `flaky`:

```bash
PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test \
  playwright/sources.spec.ts playwright/portfolio.spec.ts playwright/wallet-history.spec.ts \
  -g "keeps a long rejected row|persists a source of every intake kind|keeps the import action in view with eight statements|names a missing backup|lists the history's received and spent movements" \
  --repeat-each=10 --workers=6 --reporter=json
```

One run, `--repeat-each=10`, six workers: `expected: 50, unexpected: 0, flaky: 0`
in `118 086 ms`. This case, ten repetitions: min `4 249 ms`, median `7 610 ms`,
max `10 585 ms` — above the default expectation's `5 000 ms` as a whole case,
which is why the readiness is a wait and not a longer assertion. Millisecond
figures are the JSON reporter's `result.duration`.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers
bash scripts/factory-verify.sh
```

The script's integration gate runs the same case in the full suite and prints
`PASS integration` when it is green.

## What this note is not

It is not a kept report of a red run (#390), and it claims nothing about any other
case in the file or elsewhere. The figures are this machine's under six workers,
not CI's single-worker run.
