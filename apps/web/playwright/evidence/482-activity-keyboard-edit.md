# #482 — what the keyboard edit case waited for, and what it waits for now

The refusal: `bash scripts/factory-verify.sh 482` printed, on commit `d2efc6c`
with a clean tree,

```text
FAIL apps/web/playwright/activity.spec.ts::edits both fields from the keyboard alone
```

one red in the gate's full suite. The gate deletes the Playwright JSON report and
the command's stderr instead of printing either when it prints a signature
(#390), so the refusal carried no cause. This note records the cause, the
observable the case now synchronises on, and the runs that measured it.

## The state the red run had not reached

The form's focus after the edit button unmounts.

The case focuses `activity-edit-open` and presses Enter, and that button is
replaced by the edit form. `apps/web/src/components/ui/sheet.tsx` renders the
detail sheet, whose `DialogPopup` hands `FloatingFocusManager` `restoreFocus:
"popup"` (`apps/web/node_modules/@base-ui/react/dialog/popup/DialogPopup.mjs:93`
of `@base-ui/react` 1.9.0). When the focused button is removed, the popup's
`focusout` handler sees focus fall to the body, focuses the popup container and
then schedules a second focus of that same container on the next animation
frame (`@base-ui/react/floating-ui-react/components/FloatingFocusManager.mjs:279-282`,
whose comment is "Re-focusing asynchronously (next frame) wins that race").

A `Tab` or a typed character that lands between the removal and that frame is
undone when the frame runs: the field the case just reached is blurred and the
characters typed in the window are dropped. The failing assertion is
`toBeFocused()` on `Counterparty` — the run's error reads `Expected: focused`,
`Received: inactive` — and a probe of the same case caught the note input still
holding `"re"` of the four characters typed before the frame moved focus.

Reproduced on the unmodified case inside one run, six workers:

```bash
PLAYWRIGHT_PORT=3113 pnpm --filter @zk-sats/web exec playwright test \
  playwright/activity.spec.ts \
  -g "edits both fields from the keyboard alone" \
  --repeat-each=80 --workers=6 --reporter=json
```

`expected: 68, unexpected: 12, flaky: 0` in `28 388 ms`. `CI` is unset, so
`retries` is 0 and a repetition that fails is `unexpected` rather than `flaky`.

## The observable the case now synchronises on

The popup's own restored focus, and the frame the popup schedules after it:

```ts
await page.keyboard.press("Enter");
await expect(dialog).toBeFocused();
await waitForFocusFrame(page);
await expect(note).toBeVisible();

await reachByTab(page, note);
```

`waitForFocusFrame` resolves on the second animation frame. The popup requests
its deferred focus in the same microtask that focuses it the first time, so by
the time `dialog` holds focus the request is queued ahead of this wait's own
first frame; the second frame therefore cannot run before the popup's focus has
run. When the wait resolves the app has no focus change pending, and the `Tab`
that follows lands on Note and stays there.

No assertion changed, and no expectation gained a `timeout`: the focus, the two
field values and the saved detail rows all still open at Playwright's default.
Nothing in `apps/web/src` switches a behaviour for a test (ADR-0017).

## The measurement

The same command as above, after the change:

- `--repeat-each=80 --workers=6`: `expected: 80, unexpected: 0, flaky: 0` in
  `17 754 ms`.
- `--repeat-each=120 --workers=6`: `expected: 120, unexpected: 0, flaky: 0` in
  `25 853 ms`.

The suite the gate runs, `pnpm --filter @zk-sats/web exec playwright test
--reporter=json` at `PLAYWRIGHT_PORT=3113`, three consecutive runs: `expected:
113, unexpected: 0, flaky: 0` each, in `21 640 ms`, `21 999 ms` and `21 833 ms`.

## What a fresh checkout runs

```bash
pnpm install --frozen-lockfile
pnpm test:integration:setup          # once per machine, for the browsers
bash scripts/factory-verify.sh 482
```

The script's integration gate runs the same case in the full suite and prints
`PASS integration` when it is green.

## What this note is not

It is not a kept report of a red run (#390), and it claims nothing about any
other case in the file or elsewhere. The figures are this machine's under six
workers, not CI's single-worker run.
