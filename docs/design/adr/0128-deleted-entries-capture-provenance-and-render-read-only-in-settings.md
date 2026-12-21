# ADR-0128: Deleted entries capture provenance and render read-only in Settings

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-21
- Issues: #719
- Supersedes: ADR-0062 §"The mark is the id and the deletion's clock"'s clauses
  that the row is "exactly `{ id, deletedAt }`" with "nothing else is stored"
  and that "no new key is added, because no view reads the store"; ADR-0062
  §"What the mark is not"'s clause "No view lists, counts, sorts or draws a
  tombstone" and its list-surface sentence, and §Non-goals' first bullet "A
  surface that lists, restores or un-deletes a tombstoned entry. #451", only as
  to a read-only list; and ADR-0100 §"One transaction through the port, no
  version, no new stored shape"'s clauses that `DeletedEvent` stays exactly
  `{ id, deletedAt }` and stores no new shape, and ADR-0100 §Non-goals' bullet
  "A list of deleted entries with date and provenance." ADR-0062's producer
  suppression and retention/non-goals stand, as do ADR-0100's snapshot, undo,
  source-gone-refusal and none-rewritten rules. No accepted record is edited.
- Reads: ADR-0062 (the tombstone and producer suppression), ADR-0100 (the undo
  window), ADR-0103 (the landed-only hook seam), ADR-0019 and
  `docs/design/schema-versions.md` (append-only schema versions), ADR-0020 and
  ADR-0021 (the `.zksats` payload membership, format-version refusal and restore
  ordering), ADR-0054 (invalidation), `packages/core/src/ledger/deletion.ts`,
  `apps/web/src/lib/db/ledger-repository.ts`,
  `apps/web/src/lib/backup/codec.ts`,
  `apps/web/src/hooks/use-deleted-events.ts`,
  `apps/web/src/app/(app)/settings/_components/deleted-entries-card.tsx`,
  `docs/design/glossary.md`, `docs/design/schema-versions.md`,
  `docs/design/field-lists/activity.md`, `docs/design/field-lists/settings.md`
  and `docs/design/app.md`

## Context

ADR-0062 made deletion durable with a tombstone of `{ id, deletedAt }` and
suppression read by the producers, while deliberately leaving a list of deleted
entries out of scope. ADR-0100 added same-session undo and deferred a list with
date and provenance to its own provenance-and-retention ruling. At #719 a person
chose option A for that deferred surface: capture provenance at delete time and
render the list.

The tombstone already records which id a deletion removed and when, so the
producers stay suppressed. What it does not carry is the removed entry's own
date and labels, and nothing in the app renders the tombstones a person still
holds. Without that provenance an older tombstone cannot be distinguished from a
new one by its entry date, amount, type, source or description, and a list
would have nothing truthful to show.

## Decision

**A deletion captures the removed row's date and provenance beside `id` and
`deletedAt`, and a read-only Deleted entries list on Settings renders every
stored tombstone with explicit fallbacks for legacy rows; the list offers no
restore or un-delete control and writes nothing.**

### Provenance captured at delete time

`deletedEventSchema` in `packages/core/src/ledger/deletion.ts` keeps `id` and
`deletedAt` and accepts optional provenance fields copied from the stored row
inside the existing one-transaction delete in
`apps/web/src/lib/db/ledger-repository.ts`:

- `occurredAt`: the removed event's integer occurrence time;
- `type`: one of `LEDGER_EVENT_TYPES`;
- `sats`: the removed event's non-negative integer amount;
- `sourceLabel`: the copied string or `null`;
- `description`: the copied string or `null`.

A stored `null` is copied as `null`. A later rename or removal of the source
does not change the captured fields, because the tombstone copies the row at
delete time rather than deriving labels from the current sources. A second
deletion of a tombstoned id still writes nothing and keeps the first tombstone,
provenance included. The schema refuses malformed `id`, `deletedAt` or
provenance values.

A tombstone whose provenance fields are absent — stored before this change or
restored from a v1–v4 backup — is accepted and reads with those fields unrecorded
or `null`; it is never refused and never given invented values. A new delete
records concrete `occurredAt`, `type` and `sats`.

### No new Dexie version and no backfill

No Dexie schema version is taken: the schema stays at version 13
(`apps/web/src/lib/db/client.ts`), with no new store, index or `upgrade()`, and
no stored row is rewritten (ADR-0019). Existing `deleted-events` rows simply
gain optional fields when a new tombstone is written. There is no backfill for
entries deleted before this change: nothing recorded which row such a deletion
removed. ADR-0062's retention rule stands: a tombstone is never compacted or
expired, because one that expires is a deletion the producer could resurrect.

### `.zksats` format version 5 carries the provenance

The payload member `deletedEvents` already composes `deletedEventSchema`, so
widening the schema widens the member field for field. Because a reader that
predates the new fields would parse the member with the narrower tombstone
schema — stripping provenance while still succeeding — the format version moves
from 4 to 5: `BACKUP_FORMAT_VERSION = 5`,
`SUPPORTED_BACKUP_VERSIONS = [1, 2, 3, 4, 5]`, and the header schema admits
version 5. A predating reader refuses a v5 file as `unsupported-version`
instead of stripping provenance. This reader still restores v1–v4 files, with a
v4 file's legacy `{ id, deletedAt }` tombstones restored unchanged, and a v5
round trip writes and restores the tombstones field for field, including null
labels and descriptions. An export after an undo carries no tombstone for the
restored id.

### Read-only Deleted entries list on Settings

`SettingsScreen` mounts a Deleted entries card after the stored Strike key card
and before Delete all local data (`settings-deleted-entries`). One hook per file,
`useDeletedEvents`, reads `listDeletedEvents` under a distinct key beneath
`QUERY_KEYS.ledger.all` so the existing tombstone-id array key stays its own
shape. The list reads the store and never writes it.

For each stored tombstone the card renders one row showing:

- the deletion `deletedAt` formatted through `formatDate` from `@/lib`;
- the event `occurredAt` formatted through `formatDate`, or the explicit
  unrecorded copy when absent;
- the event `type`, translated through the existing `Activity.types.*` labels,
  never raw enum text;
- the event `sats` formatted with `formatSats` from `@/lib` followed by the
  literal ` sats`, or the unrecorded copy when absent — never `0 sats` for a
  legacy row;
- `sourceLabel` and `description`, or the explicit not-provided copy for `null`
  or absent values.

Rows are ordered deterministically most-recent deletion first (`deletedAt`
descending, `id` ascending as tie-break). An explicit empty state renders when
no tombstone is stored. All user-facing labels, empty copy and fallbacks live
under `Settings.deletedEntries` in `apps/web/messages/en.json` (`next-intl`).

The list is read-only: it renders no button, input or action and offers no
restore or un-delete control. It refreshes through invalidation of
`QUERY_KEYS.ledger.all` on a landed delete or undo, and through the local-data
cleared/restored notifications plus the query-cache clear on a landed
delete-all or restore, so the rows follow the `deleted-events` store across
delete, undo, delete-all and restore.

## Supersedes

This record supersedes the clauses named in its header, by clause and without
editing any accepted record:

- ADR-0062's tombstone-is-exactly-`{ id, deletedAt }` clause and its no-list
  clause now hold with the optional provenance fields and the read-only list
  decided here; ADR-0062's producer suppression, hard delete, store, port,
  payload-member decision and no-expiry/no-backfill retention stand.
- ADR-0100's `DeletedEvent`-stays-exactly-`{ id, deletedAt }` clause now holds
  with the optional provenance fields; its deferred list-with-date-and-
  provenance non-goal is decided here; its snapshot, one-transaction undo,
  source-gone refusal, none-rewritten and restore-writes-its-tombstone rules
  stand.

## Consequences

- **The tombstone schema, capture and legacy read are held at their seams.**
  `packages/core/src/ledger/deletion.test.ts` holds the provenance-carrying
  shape, a legacy tombstone with absent fields preserved, null copy and
  malformed-value refusal; `apps/web/src/lib/db/ledger-mutations.test.ts` holds
  the delete-time capture beside `id`/`deletedAt`, null copy, source-rename
  stability, no rewrite of a seeded legacy tombstone, duplicate deletion,
  failed-write atomicity, undo and producer suppression;
  `apps/web/src/lib/db/ledger-repository.test.ts` holds the port's capture and
  legacy read.
- **The backup boundary is held by the backup suite.**
  `apps/web/src/lib/backup/codec.test.ts` holds version 5 and the version-6
  refusal; `payload.test.ts` holds provenance round-trip, legacy parse and
  malformed refusal; `assembly.test.ts` and `export.test.ts` hold stored
  provenance carriage and the undo case; `restore.test.ts` holds the v5 round
  trip, v1–v4 restoration including v4 legacy tombstones, and the empty case.
- **The list is held at the hook, card and browser seams.**
  `apps/web/src/hooks/use-deleted-events.test.tsx` holds the landed delete,
  undo, delete-all and restore updates including legacy rows;
  `apps/web/src/app/(app)/settings/_components/deleted-entries-card.test.tsx`
  holds row values, formatting through `@/lib`, fallbacks, empty state,
  deterministic order, no control and no write;
  `settings-screen.test.tsx` holds the card's mount; and
  `apps/web/playwright/settings.spec.ts` holds the flow through the browser,
  with navigations through `apps/web/playwright/settle.ts`.
- **The current specification states the new fields and surface.**
  `docs/design/schema-versions.md` version 7 records the provenance fields and
  that no additional Dexie version is taken, with no expiry or backfill;
  `docs/design/glossary.md`'s **Deletion** names the provenance and read-only
  list, and **Backup file** names version 5; `docs/design/field-lists/activity.md`
  §Entry actions records the captured provenance in the Delete effect row;
  `docs/design/field-lists/settings.md` carries the Deleted entries field rows;
  and `docs/design/app.md` §Settings names the card in the composition order and
  its rendered states.
- **No product contract beyond the tombstone and payload version moves.** No
  `apps/api` route, response schema or `LedgerEvent` field changes, and no
  producer-suppression or ledger-read behavior changes.

## Non-goals

- A restore or un-delete control on the Deleted entries list. The list is
  read-only and writes nothing.
- Expiring, compacting or backfilling tombstones for entries deleted before
  the provenance fields existed.
- Taking a new Dexie schema version or rewriting existing rows.
- Changing producer suppression, the hard delete, Activity/Home/Sources reads,
  or the `events` rows.
- Undoing a delete-all or a restore operation itself; the restore window end is
  ADR-0129.
- Editing any accepted decision record.
