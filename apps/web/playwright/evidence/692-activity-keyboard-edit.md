# #692 — the keyboard edit case in Firefox: focus never landed, and where it lands now

The case: `activity text edit › edits both fields from the keyboard alone`
in `apps/web/playwright/activity.spec.ts`. It focuses
`activity-edit-open`, presses Enter, and asserts the dialog holds focus;
`waitForFocusFrame` (from #482) then lets the popup's deferred frame run,
and Tab reaches Note, then Counterparty, then the save control, whose
saved detail rows read "rent" and "Ana".

## What Firefox did before the fix

Widening the `firefox` project's grep in `apps/web/playwright.config.ts`
to select the case and running it once under `--project=firefox` failed
deterministically at the first assertion:

```text
Error: expect(locator).toBeFocused() failed
Locator: getByRole('dialog')
Expected: focused
Received: inactive
Timeout: 5000ms
```

A probe of the same case sampled `document.activeElement` every 100 ms
for 1 200 ms after Enter. Every sample read `BODY`, `inDialog: false`,
with the edit form present (`activity-edit-note` mounted,
`activity-edit-open` gone). Focus had not arrived late: in Firefox the
popup's restored focus — the `focusout`-to-body path #482 describes,
which focuses the popup container and re-focuses it on the next frame —
never ran, so focus stayed on the body indefinitely. The Chromium case's
two-frame wait is calibrated to a deferred focus that Firefox never
schedules, so no synchronisation change in the spec could wait for it.

## The observable the case now synchronises on

Focus inside the sheet, held by the dialog itself, restored by the owned
edit panel when it opens. `EditLedgerEventText`
(`apps/web/src/app/(app)/activity/_components/edit-ledger-event-text.tsx`)
now focuses its containing `[role="dialog"]` in an effect that runs when
the panel opens — the same element Chromium's popup restore lands on, so
the case's assertions are unchanged in both browsers:

```ts
await page.getByTestId("activity-edit-open").focus();
await page.keyboard.press("Enter");
await expect(dialog).toBeFocused();
await waitForFocusFrame(page);
```

No assertion was dropped or given a timeout, the Tab sequence and both
saved-value assertions still run in Chromium, and nothing in
`apps/web/src` branches on a browser or a test (ADR-0017). The vendored
`components/ui/sheet.tsx` primitive is untouched (§7.2).

## The measurement

Repeated runs of the single case, `CI` unset (so a failing repetition is
`unexpected` rather than `flaky`), at the round's own port:

```bash
PLAYWRIGHT_PORT=3213 pnpm --filter @zk-sats/web exec playwright test \
  playwright/activity.spec.ts \
  --project=firefox -g "edits both fields from the keyboard alone" \
  --repeat-each=30 --workers=6 --reporter=json
```

Firefox: `expected: 30, unexpected: 0, flaky: 0`.

```bash
PLAYWRIGHT_PORT=3213 pnpm --filter @zk-sats/web exec playwright test \
  playwright/activity.spec.ts \
  --project=chromium -g "edits both fields from the keyboard alone" \
  --repeat-each=30 --workers=6 --reporter=json
```

Chromium: `expected: 30, unexpected: 0, flaky: 0`.

The `firefox` project in `apps/web/playwright.config.ts` now greps
`/signed BTC icon|edits both fields from the keyboard alone/`, so the
integration gate selects the case in Firefox; a green gate proves it ran
there.

## What this note is not

It claims nothing about any other case in the file. The figures are this
machine's under six workers, not CI's single-worker run.
