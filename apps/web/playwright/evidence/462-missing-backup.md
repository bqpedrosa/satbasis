# #462 — what the missing-backup case raced, and what it does instead

Ticket finding: `apps/web/playwright/portfolio.spec.ts`'s "names a missing backup
instead of counting zero days" red once in three verify runs of one tree, with
about a fifth of a second's margin against Playwright's default `5 000 ms`
expectation. No report of the red survives the gate (#390, out of scope), so this
note records the arrange the case now starts from, the observable it
synchronises on and the repeated run that measures it.

## The window the case opened at

`gotoSettled`, over a running demo seed.

The case seeded only `lastBackupAt: null` and navigated `/`. With no
`zk-sats.demo-seeded` flag, `LocalStoreProvider` runs `seedDemoFixtures` — 30
events and three sources — and `useBackupWarnings` reads `countEvents` while
`usePortfolio`'s queries resolve over the same rows. ADR-0061's 4 000 ms stall
timer is that seed measured from the other side (`apps/web/playwright/evidence/
441-stalled-seed.md`), and the case's first expectation had to fit the seed, the
portfolio queries and the warning's mount into `5 000 ms`.

## The arrange the case now starts from

No demo seed at all.

```ts
await seedPreferences(page, { currency: "USD", lastBackupAt: null });
await seedLedger(page, [
  acquisition("evt_backup_warning", DECEMBER_1, 100_000, 1_000),
]);
```

`seedLedger` is the file's own wrapper over `seedLedgerRows`
(`apps/web/playwright/ledger-helpers.ts`): it sets `zk-sats.demo-seeded`
(`skipDemoSeed`), settles `/` on the empty store it asserts with
`portfolio-empty`, writes the one acquisition through IndexedDB and reloads. So
the log is one row the case owns, `countEvents` is 1 without a demo seed running,
and no ADR-0061 stall is in the window.

## The observable the case now synchronises on

The warning region's own published link:

```ts
await page.waitForFunction(
  () =>
    document.querySelector(
      '[data-testid="portfolio-warnings"] a[href="/settings"]',
    ) !== null,
);
```

`PortfolioSection` renders `PortfolioWarnings` only after `usePortfolio` resolves,
and `useBackupWarnings` adds the backup-age warning inside it. The three
assertions — "No backup yet" visible, `href="/settings"`, and
"Last backup was 0 days ago" counted 0 — stay exactly as they were and still open
at Playwright's default; the readiness is `page.waitForFunction`, the wait
`settle.ts` already uses, whose budget is the readiness budget. Nothing in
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
in `118 086 ms`. This case, ten repetitions: min `2 372 ms`, median `2 703 ms`,
max `6 774 ms`. The default `5 000 ms` is a ceiling on one expectation rather than
on a case, and no assertion here gained a timeout: the readiness is a wait, and the
seed the case used to race is no longer in its window at all. Millisecond figures
are the JSON reporter's `result.duration`.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers
bash scripts/factory-verify.sh
```

The script's integration gate runs the same case in the full suite and prints
`PASS integration` when it is green.

## What this note is not

It is not a kept report of a red run (#390), it does not retune ADR-0061's
`4 000 ms` demo-seed stall or ADR-0074's `4 000 ms` mock-worker stall, and it
claims nothing about any other case in the file or elsewhere.
