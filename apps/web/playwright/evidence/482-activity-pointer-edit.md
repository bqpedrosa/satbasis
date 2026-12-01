# #482 — what the pointer edit case waits for, and what it waits for now

The second send-back: `bash scripts/factory-verify.sh 482` printed, on the
delivery tree with a clean worktree,

```text
FAIL apps/web/playwright/activity.spec.ts::writes a note and a counterparty and keeps them across a reload
```

one red in the gate's full suite, with no cause printed beside it (#390). This
note records the cause, the observable the case now synchronises on, the runs
that measured it, and nothing else.

## The state the red run had not reached

The cleared note had not reached the form's draft.

The case opens the detail sheet, clicks `activity-edit-open`, and the button is
replaced by the edit form. `apps/web/src/components/ui/sheet.tsx` renders the
detail sheet, whose `DialogPopup` hands `FloatingFocusManager` `restoreFocus:
"popup"` (`apps/web/node_modules/@base-ui/react/dialog/popup/DialogPopup.mjs:93`
of `@base-ui/react` 1.9.0). When the focused button is removed, the popup's
`focusout` handler focuses the popup container and schedules a second focus of
that same container on the next animation frame
(`@base-ui/react/floating-ui-react/components/FloatingFocusManager.mjs:279-282`).
That frame's render re-applies the controlled input's `value`, which is still
the stored figure.

A clear that lands in that window is undone before it is reported. The probe
below reads the note input the moment `fill("")` returns, on the failing
repetition:

```text
reopenNote="rent"
afterClear="rent"
ddAfterClick="rent"
```

The field never went empty, so the save wrote `rent` back and the detail row
the case asserts on kept the value it already showed. The failing assertion is
`toHaveText("Not provided")` receiving `"rent"`, at the detail read that
follows the second save, in "writes a note and a counterparty and keeps them
across a reload". The keyboard case in the same file
already waits for this frame (`482-activity-keyboard-edit.md`); this case's two
pointer opens did not.

## The observable the case now synchronises on

The popup's own restored focus, and the frame the popup schedules after it, as
the keyboard case does:

```ts
await page.getByTestId("activity-edit-open").click();
await waitForFocusFrame(page);
```

`waitForFocusFrame` is the helper the keyboard case already carries: it resolves
on the second animation frame, so the popup's deferred focus has run and the app
has no focus change pending before the case types into the form. No assertion
changed, no expectation gained a `timeout`, and nothing in `apps/web/src`
switches a behaviour for a test (ADR-0017).

## The measurement

Before, the same case without the wait:

- `PLAYWRIGHT_PORT=3113 pnpm --filter @zk-sats/web exec playwright test playwright/activity.spec.ts -g "writes a note and a counterparty and keeps them across a reload" --repeat-each=60 --workers=6 --reporter=json`:
  `expected: 58, unexpected: 2, flaky: 0` in `19 365 ms`.

After:

- the same command with `--repeat-each=100`: `expected: 100, unexpected: 0,
  flaky: 0` in `29 220 ms`.
- the same command with `--repeat-each=150`: `expected: 150, unexpected: 0,
  flaky: 0` in `43 844 ms`.

The suite the gate runs, `pnpm --filter @zk-sats/web exec playwright test
--reporter=json` at `PLAYWRIGHT_PORT=3113`, two separate runs: `expected: 115,
unexpected: 0, flaky: 0` each, in `23 487 ms` and `24 235 ms`.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers
bash scripts/factory-verify.sh 482
```

The script's integration gate runs the same case in the full suite and prints
`PASS integration` when it is green.

## What this note is not

It is not a kept report of a red run (#390), and it makes no claim about any
other case in the file or elsewhere beyond the counts above. The figures are
this machine's under six workers, not CI's single-worker run.
