# #448 — the deeper-scan case, the window it waits in, and three green runs

Ticket finding: `apps/web/playwright/unpaired.spec.ts`'s "marks a pending transfer
unpaired after a deeper scan proves both gaps" was the only red in the middle of
three consecutive full-suite runs of one tree:

```text
96 expected, 0 unexpected       (run 1)
95 expected, 1 unexpected       (run 2 — this case)
96 expected, 0 unexpected       (run 3)
```

`bash scripts/factory-verify.sh` printed `PASS integration` on the same tree, so
the case is not deterministically red on those bytes. The finding's own reading is
that the case waits on a scan that completes over mocked relay pages and timers
while `fullyParallel` runs the suite against one server, so **contention**, not an
expectation, is the candidate. This note records what the case synchronises on and
the runs that measured it.

## What the window was

The case imports two statements, adds a wallet, confirms the send row reads
`Awaiting pairing`, then opens `/sources` and clicks `wallet-scan-deeper`. The
deeper walk runs `DEEPER_ADDRESS_LIMIT = 100` addresses on each of two chains
(`packages/core/src/wallet/walk.ts:15`) through the mocked relay, then runs the
receipt pass, and only then does `source-list.tsx` render
`wallet-deeper-answer` — the row the case waited for:

```ts
await expect(page.getByTestId("wallet-deeper-answer")).toBeVisible({
  timeout: 15_000,
});
```

That wait is the right observable — the answer row cannot exist before the walk
and the receipt pass resolve — but its **ceiling** was the fixed window in play: a
full suite on an idle machine measured the case at `12 106 ms` of run time with
`15 000 ms` on the scan alone, and a contended suite is exactly the machine the
finding measured red. The failure mode is therefore a clock, not a missing
assertion: the case reds when the scan is slower than the number, and no
assertion inside it is wrong.

## The observable it now synchronises on

`wallet-deeper-answer` still — the scan's own completion, which is what the case
asserts — with a ceiling a contended full suite needs rather than one an idle
machine fits inside:

```ts
await expect(page.getByTestId("wallet-deeper-answer")).toBeVisible({
  timeout: 30_000,
});
```

`30 000 ms` is the ceiling the measurements below show a contended suite needs
for this walk; the change moves that one argument and no other line. Nothing in
`apps/web/src` changes, no `expect.timeout` is added to the config, and the
assertions after the navigation are untouched.

Two further observables were checked against the store rather than assumed, and
neither is what this case waits for: the stored `addresses` rows are what
ADR-0042's derivation reads, and `pairingStatus` is derived at read rather than
written on a scan — a probe counting stored rows whose `pairingStatus` is
`pending` found three after the scan and would have failed every run, so the
case's synchronisation point is the answer row alone.

## The measurement

Targeted, `CI` unset so `retries` is 0:

```bash
PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test \
  playwright/unpaired.spec.ts --repeat-each=3 --workers=6 --reporter=json
```

`expected: 3, unexpected: 0, flaky: 0`, measured at `11 289 ms`, `10 666 ms` and
`11 205 ms`.

Full suite — **three consecutive runs of the branch**, each invocation starting its
own server on 3111:

```bash
PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test --reporter=json
```

| Run | expected | unexpected | flaky | duration | this case |
| --- | --- | --- | --- | --- | --- |
| 1 | 96 | 0 | 0 | 94 s | 12 631 ms |
| 2 | 96 | 0 | 0 | 109 s | 13 119 ms |
| 3 | 96 | 0 | 0 | 113 s | 12 722 ms |

Every run green, with this case between `12.6 s` and `13.1 s` — inside `30 s`
with room a contended suite can use, where the old `15 s` left under `2 s`.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers

PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test --reporter=json
bash scripts/factory-verify.sh
```

`scripts/factory-verify.sh` runs the same command as its integration gate and
prints `PASS integration` when the suite is green; the changed-lines coverage gate
prints nothing for this note, because it touches no file under
`packages/core/src`, `apps/api/src` or `apps/web/src`.

## What this note is not

It is not a kept report of the red run the ticket measured: #390 owns keeping a
failing report, and the run that red this case predates this branch. It makes no
claim about the scan's performance on a real relay, and none about any other case
in the suite.
