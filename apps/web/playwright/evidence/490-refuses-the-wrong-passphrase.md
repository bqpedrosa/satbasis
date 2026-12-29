# #490 — what the wrong-passphrase case waits on, and the two reds it carries

Ticket finding: `apps/web/playwright/settings.spec.ts`'s "refuses the wrong
passphrase and leaves the data alone" was red twice on the Windows host this
project ran on until 2026-12-01, and neither red was read to a cause: run
461-2 kept only a signature, because the gate of the day read a failing case's
file and title out of the report and then deleted it, and run 244's log holds a
failure two assertions past this case's wait. The case is not repaired, because
a repair cannot be specified from a cause nobody read. The three runs below —
655 executions, `unexpected: 0` — are the one measurement here that cannot be
taken again, so this note records what the case waits on now and what turns a
third red into work.

## The case

`apps/web/playwright/settings.spec.ts`'s "refuses the wrong passphrase and leaves
the data alone" (`:202-244`), which exports a backup under `correct horse battery
staple`, restores it with `wrong passphrase`, waits on the restore dialog's error
text, then cancels and asserts the ledger is untouched.

## The two reds

Both are from the retired Windows host, on 2026-11-30.

Run 461-2 — its integration gate log holds one line about the case, after `PASS
lint`, `PASS typecheck`, `PASS build` and `PASS unit`:

```text
FAIL apps/web/playwright/settings.spec.ts::refuses the wrong passphrase and leaves the data alone
```

and no cause beneath it: the certifier printed the signature and deleted the
report, which is the loss `docs/agents/adr/0022` is about.

Run 244 — its suite log ran 66 tests, and holds the case and its cause:

```text
  x  31 [chromium] › playwright\settings.spec.ts:200:7 › settings screen › refuses the wrong passphrase and leaves the data alone (11.9s)
```

```text
  22) [chromium] › playwright\settings.spec.ts:200:7 › settings screen › refuses the wrong passphrase and leaves the data alone

    Error: expect(locator).toHaveCount(expected) failed

    Locator:  getByTestId('source-row')
    Expected: 3
    Received: 0
    Timeout:  5000ms

      236 |     await page.getByTestId("backup-restore-cancel").click();
      237 |     await page.getByRole("link", { name: "Sources" }).click();
    > 238 |     await expect(page.getByTestId("source-row")).toHaveCount(3);
          |                                                  ^
        at <repo>\apps\web\playwright\settings.spec.ts:238:50
```

That is the assertion after the dialog was cancelled and the case navigated to
Sources — this tree's `:240`, two lines below the log's `:238` — so the case's
wrong-passphrase expectation had already passed: Playwright reports the first
failure, and the one it reports is not the restore wait. The run printed 43 `x`
and 23 `ok` of 66 tests with `23 passed (2.6m)` at exit 1, and `source-row`
expecting 3 and receiving 0 recurs in seven other cases of that log (`Expected:
3` at `:560`, `:587`, `:641`, `:691`, `:718`, `:1007` and `:1098`), under
`<repo>\…` paths: that red is suite-wide on that host, not this case's wait.
Neither red is claimed as diagnosed here. The log's `:238` is that tree's line —
its case opened at `:200`, this tree's at `:202` — and is quoted as the log holds
it.

## The observable the case synchronises on now

Nothing was changed, so the case still waits on the restore dialog's error text:
it clicks `backup-restore-submit` at `settings.spec.ts:230` and, at `:232-234`,
waits for `backup-restore-error` to contain "did not open the file" inside
Playwright's default `5 000 ms` expectation (`apps/web/playwright.config.ts` sets
no `expect.timeout`; its `timeout: 180_000` at `:27` is the `webServer` budget).

That text cannot render before the restore has run the backup's key derivation.
`readPayload` calls `decryptBackup` (`apps/web/src/lib/backup/restore.ts:71`,
`apps/web/src/lib/backup/codec.ts:175`), which calls `deriveKey` at `:181-185`
with `header.kdf.iterations`, written as `options.iterations ??
BACKUP_KDF_ITERATIONS` at `:156` where `BACKUP_KDF_ITERATIONS = 600_000` at `:7`.
A wrong passphrase fails AES-GCM's authentication, the failure is no `ZodError`,
so `readPayload` maps it to `unreadable` (`restore.ts:74`), the card maps that to
`restoreErrorUnreadable` (`apps/web/src/app/(app)/settings/_components/
backup-card.tsx:29`) and renders it at `:213`. The window opening at the click
holds the whole derivation.

## The measurement

Three runs on 2026-12-02, Playwright 1.64.1, each `forbidOnly: false` and no
`retries`, all exiting 0:

| Command | Executions | `expected` | `unexpected` | `flaky` | Duration |
| --- | --- | --- | --- | --- | --- |
| the whole suite, as the gate runs it: `PLAYWRIGHT_PORT=<port> pnpm --filter @zk-sats/web exec playwright test --reporter=json` | 105 | 105 | 0 | 0 | 19 533.829 ms |
| `… playwright test settings.spec.ts --repeat-each=10 --reporter=json` | 110 | 110 | 0 | 0 | 46 435.481 ms |
| the same with `--repeat-each=40` | 440 | 440 | 0 | 0 | 161 982.18 ms |

655 executions, `unexpected: 0`, `flaky: 0`. `--repeat-each` repeats the file, not
the case — `settings.spec.ts` holds 11 tests, so ten repetitions are 110
executions and forty are 440 — and the case itself ran 51 times inside the three
runs: once in the suite (`2 338 ms`), ten times (median `2 344 ms`) and forty
times (`2 286–2 493 ms`, median `2 346 ms`), every one `passed`. `CI` was unset,
so `apps/web/playwright.config.ts:10` resolved `retries` to 0 and a failed
repetition would have counted `unexpected` and not `flaky`. The reports carry
`workers: 6`, this machine's count, where the gate's CI run is one (`:11`), so
the durations describe this host.

## The tree the three runs describe

The ticket dates them at `b948e11` = master `918ddf6`. The reports were made in a
different checkout: `config.rootDir` is the main checkout,
`<repo>/apps/web/playwright`, whose
`HEAD` is `8535da0` and whose `playwright test --list` prints 105 tests in 17
files — the suite run's `expected: 105`. This tree prints 115 tests in 18 files,
so 105 is that checkout's suite and not today's. The case's bytes are unchanged
between the two: `git diff --stat 8535da0 HEAD` over the spec,
`apps/web/src/lib/backup`, the settings route folder and `apps/web/src/components`
names three files, and never the spec, the codec or the backup card.

## What a repair would take, and when the case is reopened

The case, `apps/web/playwright.config.ts` and `apps/web/src` were not changed to
settle it: no `timeout`, no per-case `retries`, no `expect.timeout`. A repair
would replace the wait with a deterministic readiness assertion rather than a
longer one, because `CONTRIBUTING.md:459` refuses a Playwright `timeout` at or
above the effective test timeout — the test budget elapses first, so the ceiling
would never be what failed — and ADR-0076's settle helper takes no timeout of its
own (`apps/web/playwright/settle.ts:18` waits on the gate with none). The
observable such a wait can read is the restore dialog's in-flight submit state,
`submitDisabled={!canRestore || isRestoring}` (`backup-card.tsx:176`, with
`isPending: isRestoring` at `:40`).

The case is reopened by this case red again on the current host, read through the
cause block the integration gate prints beneath its `FAIL` signature — up to
`CAUSE_LINE_BOUND = 12` lines of the failing result's `error.message` and
`error.stack`, one `  cause: <line>` at a time
(`scripts/lib/playwright-failures.mjs:22`, decided by `docs/agents/adr/0022`) —
rather than the signature alone. Until a red arrives with a cause, a repair stays
unspecifiable.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers
bash scripts/factory-verify.sh
```

The script's integration gate runs this case in the full suite and prints `PASS
integration` when it is green. The changed-lines coverage gate prints nothing for
this note: it touches no file under `packages/core/src`, `apps/api/src` or
`apps/web/src`.

## What this note is not

It is not a kept report of a red run (#390), and it re-measures nothing: the host
that went red is retired, and a fresh run answers a question the ticket does not
ask. It claims no cause for either red, adds no assertion or wait to the case, and
says nothing about any other Playwright case in this file or elsewhere.
