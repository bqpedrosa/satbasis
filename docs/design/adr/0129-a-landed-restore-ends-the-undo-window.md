# ADR-0129: A landed restore ends the undo window

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-21
- Issues: #719
- Supersedes: ADR-0103's final sentence "A landed restore's effect on the window
  is ADR-0100's existing clause and is untouched here", and ADR-0100
  §"What undo does not reach"'s sentence "Undoing a delete-all or a restore is
  out of scope" and §Non-goals' bullet "Undoing a delete-all or a restore.",
  only as to a landed restore ending the in-session undo window. ADR-0100's
  snapshot, one-transaction restore, source-gone refusal and none-rewritten
  rules and ADR-0103's delete-all end stand; no accepted record is edited.
- Reads: ADR-0100 (the undo window and its ends), ADR-0103 (the landed-only
  hook-seam pattern), ADR-0021 (restore's validate/export/swap/preferences
  order), `apps/web/src/lib/local-data.ts`,
  `apps/web/src/lib/backup/restore.ts`,
  `apps/web/src/hooks/use-delete-ledger-event.ts`,
  `apps/web/src/hooks/use-delete-ledger-event.test.tsx` and
  `docs/design/field-lists/activity.md` §Entry actions

## Context

ADR-0100 gave a just-made deletion an in-session undo window and left undo of a
delete-all or a restore out of scope. ADR-0103 added the delete-all end at the
hook seam: `clearLocalData` notifies subscribers after its clearers finish, and
`useDeleteLedgerEvent` clears its snapshot and refusal, so a later undo press
writes nothing over a cleared ledger. It explicitly left a landed restore
untouched, so a restore that replaced the stores could still leave the old
snapshot alive: the Activity undo bar could be pressed after the restore
committed and would write the pre-restore captured row and remove its tombstone
into the restored ledger. At #719 a person chose option A for the remaining
decisions.

## Decision

**A backup restore whose store swap commits ends the in-session undo window: a
restore notification emitted at the landed swap clears the delete hook's
snapshot and refusal, and a later undo press writes nothing.**

### The notification is emitted once at the landed swap

`apps/web/src/lib/local-data.ts` gains a restore-notification seam beside
`subscribeToLocalDataCleared`: `subscribeToLocalDataRestored(listener)` returns
its unsubscribe, and a single `notifyLocalDataRestored()` emits to every
subscriber. Both are exported through the `@/lib` barrel.

`restoreBackup` in `apps/web/src/lib/backup/restore.ts` calls
`notifyLocalDataRestored()` exactly once immediately after
`await swapStores(deps, payload)` succeeds and before `applyPreferences`. This
is restore's existing landed-only boundary (ADR-0021):

- unsupported version, corrupt or unreadable payload, failed safety export,
  failed download and a failed or aborted swap all happen before the swap
  commits and notify no listener;
- a preference failure after the committed swap does not roll the swap back and
  still notifies, because the restore has landed;
- restore still writes only what the backup carries.

`clearLocalData` does not emit the restore notification; its cleared
notification is unchanged.

### The hook clears its snapshot and refusal on the notification

`useDeleteLedgerEvent` subscribes while mounted — unsubscribing on unmount — to
the restore notification and clears both `deletedEvent` and `undoRefused`,
exactly as it does for the cleared notification. Ending the window writes
nothing to any store: no row is restored, no tombstone is removed or written and
no ledger key is invalidated. A later `handleUndo` finds no snapshot and is a
no-op. ADR-0100's snapshot, source-gone-refusal and none-rewritten rules and
ADR-0103's delete-all end remain intact.

## Supersedes

This record supersedes the two clauses named in its header, only as to a landed
restore ending the window. It adds no undo of the restore or delete-all
operation itself, no persisted snapshot, and no change to ADR-0100's other
rules or ADR-0103's delete-all end.

## Consequences

- **The seam and the hook end are held by unit tests.**
  `apps/web/src/lib/local-data.test.ts` holds subscribe/unsubscribe and that
  `clearLocalData` does not emit the restore notification;
  `apps/web/src/lib/backup/restore.test.ts` holds that a listener is called once
  after a committed swap and before preferences, is not called for
  unsupported-version, corrupt, unreadable, safety-export, download or swap
  failures, and is called even when applying preferences throws;
  `apps/web/src/hooks/use-delete-ledger-event.test.tsx` holds "C8 — a landed
  restore ends the undo window and its later undo is a no-op", the failed
  pre-swap restore leaving undo able to restore the captured row, and the
  committed-swap-with-throwing-preferences case, beside the existing delete-all
  end, source-gone refusal, replacement and landed-undo cases.
- **The current specification states the end.**
  `docs/design/field-lists/activity.md` §Entry actions' Undo loss row names the
  landed restore beside second deletion, reload and landed delete-all;
  `docs/design/glossary.md`'s **Restore** entry names that a landed restore
  ends the in-session undo window while a failed pre-swap restore leaves it
  open.
- **No product contract beyond the window end moves.** No store shape, backup
  format member, Dexie version or restore ordering changes; a restore still
  writes only what the file carries.

## Non-goals

- Undoing a delete-all or a restore operation itself.
- Persisting the delete snapshot so undo survives a reload or a restore.
- Reopening or extending the undo window after a restore.
- Changing ADR-0100's snapshot, source-gone refusal or none-rewritten rules, or
  ADR-0103's delete-all end.
- Editing any accepted decision record.
