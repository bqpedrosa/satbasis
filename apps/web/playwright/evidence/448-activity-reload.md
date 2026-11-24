# #448 — what the note/counterparty case reloads after

Ticket finding: `apps/web/playwright/activity.spec.ts`'s "writes a note and a
counterparty and keeps them across a reload" was red once in nineteen runs — the
verify gate refused a docs-only change on it, and the same case then passed
eighteen executions of the same tree. `scripts/factory-verify.sh` deletes
Playwright's JSON report when it prints a signature (#390), so the assertion that
broke could not be recovered. This note records the observable the case now
reloads after and the runs that prove it.

## What the case asserted before, and why that is not the write

The case saved the edit, asserted the dialog's detail rows read `rent` and `Ana`,
asserted the save button was gone, and then reloaded. Every one of those
assertions is about what the **dialog** renders. The write the reload depends on
is different: the `events` row in Dexie, written by `setStoredLedgerEventText`
(`apps/web/src/lib/db/ledger-mutations.ts`) and read back by a fresh document.

A render can settle before the store does — the mutation's own result can feed the
dialog while the row's transaction is still committing, and a reload issued in
that gap aborts the page with the document's queries still in flight. That gap is
the candidate the ticket names ("a reload that can follow the edit's write before
the page settles"), and a reload is exactly when it turns into a red.

## The observable the case now synchronises on

The stored `events` row. `seedLedgerRows` writes the case's event with
`id: "evt_sole"`, so the row has a name the case can read. `ledger-helpers.ts`
gains `waitForStoredEventText(page, id, text)`, which opens `zk-sats` from the
page, reads the row, and polls with `expect.poll` until its `note` and
`counterparty` are the values the case wrote — `null` for a cleared note, which
is what `setLedgerEventText`'s trim-and-null rule stores. Each reload is preceded
by that wait:

```ts
await waitForStoredEventText(page, "evt_sole", {
  note: "rent",
  counterparty: "Ana",
});
await page.reload();
```

and, after the note is cleared, by the same call with `note: null`. The wait is a
page-level read of the store the reload depends on; nothing in `apps/web/src`
changes, no `expect.timeout` is added and no assertion moves.

## The measurement

Targeted, `CI` unset so `retries` is 0:

```bash
PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test \
  playwright/mock.spec.ts playwright/activity.spec.ts \
  -g "renders health data served by the MSW handler|writes a note and a counterparty" \
  --repeat-each=5 --workers=6 --reporter=json
```

`expected: 10, unexpected: 0, flaky: 0`, the five repetitions of this case
measured at `6 410 ms`, `6 311 ms`, `5 659 ms`, `4 162 ms` and `4 236 ms`.

Full suite, each invocation starting its own server on 3111:

| Run | expected | unexpected | flaky | duration | this case |
| --- | --- | --- | --- | --- | --- |
| 1 | 96 | 0 | 0 | 94 s | 7 315 ms |
| 2 | 96 | 0 | 0 | 109 s | 10 102 ms |
| 3 | 96 | 0 | 0 | 113 s | 9 697 ms |

Three consecutive green full-suite runs of the branch, with the reload preceded by
the stored-row read every time.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers

PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test --reporter=json
bash scripts/factory-verify.sh
```

`scripts/factory-verify.sh` runs the same command as its integration gate and
prints `PASS integration` when the suite is green. The changed-lines coverage gate
prints nothing for this note: it touches no file under `packages/core/src`,
`apps/api/src` or `apps/web/src`.

## What this note is not

It is not a kept report of a red run. #390 is out of scope, and #440 owns the
delete-and-remove red this file also carries. This note claims nothing about the
other reloads in `activity.spec.ts`: the case it measures is the note/counterparty
one, and the rest are #440's.
