# ADR-0103: A delete-all ends the undo window

- Status: Accepted
- Date: 2026-12-11
- Issues: #548
- Supersedes: ADR-0100 §"What undo does not reach"'s sentence "Undoing a
  delete-all or a restore is out of scope: the snapshot is one just-made
  single deletion only", and ADR-0100 §Non-goals' bullet "**Undoing a
  delete-all or a restore.** The snapshot is one just-made single deletion,
  held in screen state", only as they apply to a delete-all. ADR-0100's
  snapshot, one-transaction restore, source-gone refusal and
  none-rewritten rules, and its restore clause — a restore writes its
  tombstone back with no snapshot anywhere — stand by name, and no accepted
  record is edited.
- Reads: ADR-0100 (the undo window and its ends), ADR-0062 (the tombstone an
  undo removes),
  `apps/web/src/hooks/use-delete-ledger-event.ts`,
  `apps/web/src/hooks/use-delete-ledger-event.test.tsx`,
  `apps/web/src/lib/local-data.ts`, `docs/design/field-lists/activity.md`
  §Entry actions

## Context

ADR-0100 gave a just-made deletion an undo window with named ends: a second
deletion replaces the snapshot, a reload drops it, a landed undo clears it and
a source-gone refusal keeps it with its copy. A landed delete-all
(`clearLocalData`, the Settings delete-data action) was named only as out of
scope: while the Activity screen state was alive, the snapshot survived a
delete-all, so its undo notice could be offered over a cleared ledger and a
press would write the captured row back — with its tombstone removed — into a
store the person had just emptied. Routed navigation away from Activity
already dropped the snapshot with the screen state; the delete-all end was
missing at the seam that holds it.

## Decision

**A landed delete-all ends the undo window: the snapshot is cleared and the
undo notice goes with it, and a later undo press writes nothing.**

- **The end is at the hook seam, on a landed clear only.**
  `apps/web/src/lib/local-data.ts` notifies its subscribers once
  `clearLocalData()` has completed every registered clearer;
  `useDeleteLedgerEvent` subscribes while mounted (unsubscribing on unmount)
  and on that notification clears both the snapshot and the refusal state.
  A `clearLocalData()` that throws `LocalDataClearError` midway notifies no
  one and keeps today's behaviour.
- **Ending the window writes nothing.** No row is restored, no tombstone is
  removed or written, and no source-gone or storage refusal is raised from
  the stale snapshot: after the clear, `handleUndo` finds no snapshot and is
  a no-op. The clear itself is still the registered clearers' walk; this
  record adds no clearer and displaces none.
- **ADR-0100's other rules stand.** The snapshot is still the exact row the
  delete captured, held in memory only; a landed undo still re-inserts it and
  removes its tombstone in one transaction; the source-gone refusal still
  refuses; and undo still rewrites none of the survivor, group or
  `utxos.linkedEventId` rows a deletion left. A landed restore's effect on
  the window is ADR-0100's existing clause and is untouched here.

## Consequences

- **The end is held at the hook seam.**
  `apps/web/src/hooks/use-delete-ledger-event.test.tsx`'s "a cleared local
  store ends the undo window": delete a stored event through the hook, run
  `clearLocalData()`, and the case finds `deletedEvent` null, `undoRefused`
  false, a subsequent `handleUndo()` restoring no row and removing no
  tombstone, and no `ledger` invalidation. The hook's existing ends — second
  deletion replaces, landed undo clears, source-gone refusal — are held by
  the cases beside it in the same file.
- **The notification is readable beside the clear it follows.**
  `subscribeToLocalDataCleared` in `apps/web/src/lib/local-data.ts` returns
  its unsubscribe, mirroring `registerLocalDataClearer`'s shape, and is
  exported through the `@/lib` barrel; `pnpm lint` decides the barrel and
  boundary shapes.
- **The current specification states the fifth end.**
  `docs/design/field-lists/activity.md` §Entry actions' "Undo loss" row gains
  the landed delete-all beside the second deletion and the reload.
