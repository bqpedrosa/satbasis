# ADR-0100: A deleted ledger entry can be undone in the same session

- Status: Accepted
- Date: 2026-12-10
- Issues: #451
- Supersedes: ADR-0062 §"What the mark is not"'s sentence "There is no undo, no
  list of deleted entries and no un-delete — #451 files that surface rather
  than leaving it in prose", only as a statement that undo does not exist; the
  clause's other two items stand. Also ADR-0062 §Non-goals' first bullet, "A
  surface that lists, restores or un-deletes a tombstoned entry. #451", only
  as to restoring one just-deleted entry in the same session; a list of
  deleted entries stays that bullet's non-goal. Also ADR-0057 §Non-goals'
  bullet "**An undo, or a surface that lists deleted entries.** The hard
  delete is irreversible, and #421's out-of-scope names undo as a separate
  decision", only as to an undo of the single just-made deletion; the hard
  delete itself, with its tombstone (ADR-0062), is unchanged. No accepted
  record is edited, and neither record's account of what a deletion writes
  changes.
- Reads: ADR-0062 (the tombstone undo removes), ADR-0057 (§"What a deletion
  leaves the other rows reading as", as corrected by ADR-0063 and ADR-0071),
  ADR-0070 (the producers' suppression undo lifts by removing the mark),
  ADR-0054 (a landed write moves the `ledger` key and a refusal moves
  nothing), ADR-0016 and ADR-0004 (the restore member is declared in core and
  implemented once where Dexie lives), ADR-0019 (no version is taken),
  ADR-0020 and ADR-0021 (the `.zksats` member stays the tombstone set alone),
  ADR-0023 (no stored event names a source that is not stored),
  `packages/core/src/ledger/deletion.ts`,
  `packages/core/src/ledger/repository.ts`,
  `apps/web/src/lib/db/ledger-mutations.ts`, `apps/web/messages/en.json` and
  `docs/design/field-lists/activity.md` §Entry actions

## Context

ADR-0062 made a deletion durable: the row goes, a `deleted-events` tombstone
stays, and the three producers write nothing for that id again. It left the
surface that takes a deletion back to #451, in the same breath as the list of
deleted entries. The two are different decisions. A list needs its own
provenance and retention ruling; taking back a deletion made moments ago in
the same session needs only the row the delete already read, held where the
screen already lives. This record decides the second and leaves the first.

Two boundaries the design already draws shape the decision. ADR-0057 states
what a deletion leaves the other rows reading as — the survivor's stored
pairing fields are not rewritten, a group row is left stored, and a
`utxos.linkedEventId` naming the removed row is carried, not cleared
(ADR-0063, ADR-0071) — so an undo that rewrote any of those rows would undo
more than the deletion did. And ADR-0023's rule, carried by ADR-0057's
reassignment, is that no stored event names a source that is not stored, so
an exact-row restore whose named source has gone would write the dangling
reference only this path could create.

## Decision

**A deletion made from Activity's detail sheet can be taken back immediately,
from the same session: Undo re-inserts the exact row the delete captured and
removes its tombstone in the same transaction. Nothing else is rewritten.**

### The snapshot is the row as stored, held in memory only

`deleteStoredLedgerEvent` returns the exact `LedgerEvent` it removed — or
`null` when nothing was stored — instead of discarding it. That row, its
`sourceLabel`, pairing fields and `updatedAt` included, is the snapshot. It
is never re-derived on undo: a source renamed between the deletion and the
undo does not relabel the restored row, because undo writes the captured row
and nothing else. The snapshot lives in the delete hook's screen state,
owned above the detail sheet so it survives the sheet closing when the
deletion lands. It is never persisted, exported or written to a store; a
reload drops it with the screen state, and a second deletion replaces it, so
undo always brings back the most recent deletion and no earlier one.

### One transaction through the port, no version, no new stored shape

`LedgerRepository` gains `restoreEvent(event)`, declared in
`packages/core/src/ledger/repository.ts` and implemented once in
`apps/web/src/lib/db/ledger-repository.ts` (ADR-0016, ADR-0004): one
read-write transaction over `events` and `deleted-events` puts the row back
and deletes its tombstone. The mutation layer
(`restoreStoredLedgerEvent` in `apps/web/src/lib/db/ledger-mutations.ts`)
is the only caller. No Dexie version is declared — the schema stays at 11
(ADR-0019) — and `DeletedEvent` stays exactly `{ id, deletedAt }`
(`packages/core/src/ledger/deletion.ts`, ADR-0062), because undo removes a
tombstone through the same member that reads them; it stores none of its own.

A landed undo invalidates the `ledger` query key alone, and a refusal
invalidates nothing (ADR-0054).

### Undo rewrites none of the three rows a deletion left

Undo touches the `events` row it restores and its `deleted-events` mark, and
nothing else:

- **No survivor's pairing fields.** A paired counterpart the deletion left
  stored with its `pairingStatus` and `pairedEventId` untouched (ADR-0057)
  is not rewritten at undo either. With the row back, the pair it names is
  stored again, so the survivor stops reading as ADR-0033's broken pair —
  pending in the lot walk's `brokenPairEventIds` — and reads as the pair it
  was before the deletion, badge and all.
- **No `transfer-groups` membership.** The group row the deletion left stored
  is not rewritten. With its member back, the group applies again under
  ADR-0037's reading; a group the restored row never belonged to still does
  not apply, exactly as it read while the row was gone.
- **No `utxos.linkedEventId`.** A chain-state row naming the deleted entry is
  not cleared at deletion (ADR-0063) and not rewritten at undo. With the row
  back, the carried link names a stored event again and is valid on its face;
  the wallet pass's own reading of that link (ADR-0071) resumes unchanged.

Once the tombstone is gone the producers treat the id as any stored id: a
re-import or a rescan finds the row and writes no duplicate for it
(ADR-0062, ADR-0070).

### The one refusal: the named source is gone

Undo refuses when the snapshot's non-null `sourceId` is no longer a stored
source: nothing is restored, the tombstone stands, and the refusal's copy
goes through `next-intl` (`Activity.delete.undoSourceGone`). That is
ADR-0023's no-dangling-source rule applied at the only moment this change
could break it. A `sourceId` of `null` names no source, so the refusal does
not reach such an entry and undo restores it.

### What undo does not reach

The `.zksats` member is the tombstone set alone (ADR-0020): an export after
an undo carries no tombstone for the restored id, and a restore of a backup
taken while the entry was deleted writes its tombstone back with no snapshot
anywhere, so there is nothing to undo — the snapshot was never in a store a
restore could carry. Undoing a delete-all or a restore is out of scope: the
snapshot is one just-made single deletion only, and a reload loses it by
decision rather than by accident.

## Consequences

- **The port, the implementation and the mutation are readable facts.**
  `rg -n 'restoreEvent' packages/core/src/ledger/repository.ts
  apps/web/src/lib/db/ledger-repository.ts` prints the declaration and the
  one-transaction implementation; `rg -n 'restoreStoredLedgerEvent'
  apps/web/src/lib/db/ledger-mutations.ts apps/web/src/lib/db/index.ts`
  prints the mutation layer and its barrel export; no component or hook
  imports `dexie` (CONTRIBUTING §5.1, §9.1's `check-boundaries.mjs`), and
  `pnpm typecheck` fails if the declaration and the implementation part
  company.
- **The restore and its refusal are held at the mutation seam.**
  `apps/web/src/lib/db/ledger-mutations.test.ts`: "undo puts the row back and
  leaves no tombstone" (one `db.transaction` over
  `[db.events, db["deleted-events"]]`, the schema still at version 11, the
  captured row back field for field even after the source was renamed),
  "undo leaves the survivor, the group and the utxo row as the deletion left
  them" (the survivor byte-unchanged and no longer a broken pair, the group
  row stored and still not applying), "undo rejoins a group with its member
  back so the group applies again" (that member deleted, the group resolving
  to nothing, and applying again once the row is back), the utxo's
  `linkedEventId` still naming
  the restored row), "undo refuses an entry whose source is gone" (nothing
  restored, the tombstone standing), the `sourceId: null` restore beside it,
  and "a producer pass after undo writes nothing for the restored id".
- **The hook's snapshot, replacement and invalidation are held beside the
  deletion cases.** `apps/web/src/hooks/use-delete-ledger-event.test.tsx`:
  "a second deletion replaces what undo brings back", "a landed undo brings
  the row back and invalidates the ledger key", and its source-gone refusal
  case, each asserting the `queryKey` and never a call count (ADR-0054).
  The refusal's copy is held at the screen seam:
  `apps/web/src/app/(app)/activity/_components/activity-screen.test.tsx`'s
  "shows the undoSourceGone copy when the entry's source is gone" asserts the
  rendered `activity-undo-refused` text is `Activity.delete.undoSourceGone`.
- **The backup boundary is held at the existing seams, with no backup code
  change.** `apps/web/src/lib/backup/export.test.ts`'s "an export after an
  undo carries no tombstone for the restored entry" and
  `apps/web/src/lib/backup/restore.test.ts`'s "a restore writes a tombstone
  back with nothing to undo".
- **The flow is held in the browser.** `apps/web/playwright/activity.spec.ts`'s
  "undoing a deletion brings the entry back as it was" and "a deletion is not
  undoable after a reload", navigations through `playwright/settle.ts`
  (CONTRIBUTING §8.4); run it with
  `pnpm --filter @zk-sats/web test:integration`, and `pnpm verify` for the
  whole tree.
- **The current specification states the behaviour, not only this record.**
  `docs/design/field-lists/activity.md` §Entry actions gains the undo rows:
  the control and its `Activity.delete.undo*` copy keys, the exact-row
  one-transaction effect, the source-gone refusal, the reload loss and the
  none-rewritten statement with the readings that resume.

## Non-goals

- **A list of deleted entries with date and provenance.** ADR-0062's non-goal
  stands for it; that surface is a separate decision.
- **Undoing a delete-all or a restore.** The snapshot is one just-made single
  deletion, held in screen state.
- **Undo surviving a reload.** The snapshot is in-memory by decision; a
  reload loses the affordance and the tombstone stands.
- **Rewriting survivor, transfer-group or `utxos.linkedEventId` rows at
  deletion or undo time.** The readings resume because the row is back, not
  because anything rewrote them (ADR-0057, ADR-0063, ADR-0071).
