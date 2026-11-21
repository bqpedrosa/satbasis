# ADR-0062: A deleted entry leaves a tombstone the producers read

- Status: Accepted
- Date: 2026-11-20
- Issues: #421 (this change); #169 (the deletion it makes durable); #451 (the
  surface it leaves out)
- Supersedes: ADR-0027 `:143` ("the ledger has no delete path to fall back on")
  and `:256` ("There is no delete path."), and ADR-0036 `:178` ("a spend event
  has no delete path"), `:281` ("there is no delete path") and `:314` ("a written
  spend event has no delete path"), each **only as a statement about the log**.
  What every one of them explains about its producer stands unchanged: an
  unconfirmed output still writes nothing, an ambiguous match still writes
  nothing, and `observeUtxo` still clears no recorded spend — the producers do
  not withdraw rows, and this change does not teach them to. Also ADR-0057, by
  clause: §"A delete is a delete"'s sentence "It removes the named rows from the
  `events` store and writes nothing else: no counterpart, no `transfer-groups`
  row, no `sources` row, no `strike-keys` row, no `utxos` row" — the row list is
  still exact and none of those rows is written, but a `deleted-events` row is
  now written beside the removal; §"The limit, stated" whole, because the
  producers it names no longer write the deleted entry back; §"No version and no
  format decision" whole, because this change declares both; and its
  "Durable deletion" non-goal, which is this change. No accepted record is
  edited.
- Reads: ADR-0019 and `docs/design/schema-versions.md` (the version register and
  the procedure that adds a store), ADR-0020 and ADR-0021 (the `.zksats` payload
  and the one-transaction restore), ADR-0016 and ADR-0004 (the port, and core's
  purity), ADR-0023 (D3's zero-count refusal), ADR-0026 (chain state is derived
  and is not the log), ADR-0028 (a write that wrote nothing), ADR-0046 (the
  import report's counts and its one per-row list), ADR-0054 (the invalidation
  rule), ADR-0057 (the deletion this record makes durable),
  `docs/design/field-lists/sources.md`, `docs/design/field-lists/activity.md`,
  `docs/design/field-lists/settings.md` and `docs/design/glossary.md`

## Context

#169 gave Activity a per-entry deletion and wrote its limit down: the `events`
row goes, nothing durable remembers that it did, and the producer that wrote the
entry writes it again on its next run. ADR-0057 `§The limit, stated` names the
three producers and the line each takes — `mergeImportedEvents` pushes an
incoming event when no stored row holds its id, `decideOutput` takes its
`stored === undefined` branch as a `create`, and `produceWalletSpendOutflows`
writes when no stored row holds the computed id — and hands the tombstone, its
Dexie version and its `.zksats` member to #421.

Two things make that a decision rather than an increment: a store cannot be
un-declared once a database has been opened at it, and a payload member read by a
reader that does not know it can be stripped silently, which would restore a
tombstone-free ledger over one whose deletions a person relies on.

## Decision

**A deletion leaves a durable mark beside the removed row: a `deleted-events`
store keyed by the removed event's `id`, carried in the encrypted payload, read
by the three producers, and read by nothing a person sees.**

### The mark is the id and the deletion's clock

The row is exactly `{ id, deletedAt }` — `deletedEventSchema` in
`packages/core/src/ledger/deletion.ts`. `id` is the removed event's own id, not a
new one; `deletedAt` is the deletion's clock, never the event's `occurredAt`, and
nothing else is stored. A second deletion of the same id is a no-op: no row is
written, no `deletedAt` is re-stamped, and no error is reported, because the mark
already says what a second one would say.

The write is one transaction over `events` and `deleted-events`, so a refusal
leaves neither half — the row stays and the mark is not written — and reports the
shared storage message ADR-0028 gives a write that wrote nothing. The landed
write moves the `ledger` key and a refusal moves nothing (ADR-0054); no new key
is added, because no view reads the store.

### The port carries it and core stays pure

`LedgerRepository` says what a tombstone is and what reads it:
`deleteEvents(ids, deletedAt)` is the one write, and `listDeletedEvents()` is the
one read. `apps/web/src/lib/db/ledger-repository.ts` is the single
implementation, and `clear()` empties `deleted-events` in the ledger clearer's own
transaction, so a delete-all leaves no tombstone behind (ADR-0023 D3's zero-count
rule reads the `events` store and is unchanged).

Core never sees Dexie. The tombstoned ids reach the three producers as data —
`mergeImportedEvents`'s fourth parameter and a `deletedEventIds` member on the two
producer option objects — and `apps/web/src/lib/db` reads the store once per pass
(ADR-0016, ADR-0004, CONTRIBUTING §5.1).

### What a producer does with it, and what it does not

An incoming row whose id a tombstone holds is **counted and dropped**, never
written:

- `mergeImportedEvents` counts it in a new `skipped` member of its result and in
  none of `imported`, `updated` or `duplicated`. The importer adds that count to
  the parser's own `skipped`, so the per-file figure carries both reasons a row
  was not taken; `CsvImportReport` gains no field and `unrecognisedRows` gains no
  entry (ADR-0046).
- `produceWalletOutputDecisions` returns no decision whose `receipt.id` a
  tombstone holds, on the `create` path and the `replace` path alike.
- `produceWalletSpendOutflows` skips a computed id a tombstone holds, beside its
  existing skip for a stored row.

**The suppression is of the write, not of the pass.** A decision whose receipt is
suppressed still contributes the `outflow` its decision computed, because #421's
out-of-scope narrows the change to "suppressing its creation" and refusing to
re-decide the pass. The consequence is stated rather than discovered: a stored
`selfTransferOut` may then be `paired` to a tombstoned receipt id, which
`packages/core/src/ledger/group.ts` already reads as a broken pair — pending,
consuming nothing, realising nothing (ADR-0033) — and not as a row that came
back. In `apps/web/src/lib/db/wallet-receipts.ts` the pass applies the receipts it
kept and writes every outflow it decided, so the pair is stored exactly as that
reading says.

### Dexie version 7, declared through the register

`SCHEMA_VERSION_WITH_DELETED_EVENTS = 7` in
`apps/web/src/lib/db/client.ts` repeats version 6's seven stores unchanged and
adds `deleted-events` keyed by `id` (`DELETED_EVENTS_STORE = "id"`). No upgrade
callback runs and no stored row is rewritten: a database opened below version 7
has no tombstone to migrate, and one opened at 7 gains an empty store.
`docs/design/schema-versions.md` carries the register row and the reason version
7 adds a store and transforms nothing.

### The payload member, and the reader that predates it

The `.zksats` payload gains `deletedEvents: z.array(deletedEventSchema)`, and the
file's format version moves from 2 to 3 (`BACKUP_FORMAT_VERSION = 3`,
`SUPPORTED_BACKUP_VERSIONS = [1, 2, 3]`).

The version is bumped **because of what a reader that predates the member would
otherwise do**, and that is the concrete hazard this record files:

- A v2 reader parses a payload with `backupPayloadSchema` as it stood at version
  2 — an object schema with no `deletedEvents` key — so Zod strips the member and
  the restore **succeeds**. The restored ledger then carries no tombstone, and the
  next re-import or wallet pass resurrects every entry the person deleted. A
  silent, successful, wrong restore is the failure this decision exists to
  prevent.
- A bumped version makes that reader refuse instead. It reads the header with
  `readBackupVersion` before decrypting and answers `unsupported-version`, which
  `apps/web/src/lib/backup/restore.ts` maps to
  `Settings.backup.restoreErrorVersion`. The person is told the file is from a
  newer version instead of being quietly handed a ledger with its deletions
  erased.
- A v1 or v2 file still restores on this reader: `deletedEvents` defaults to
  `[]`, so an older file writes its own contents and no tombstone.

Restore swaps the store inside the one replacement transaction it already owns
(ADR-0021): `replaceStores` clears and rewrites eight stores, of which six are the
payload's and two — `addresses` and `utxos` — are chain state a restore clears
rather than carries (ADR-0026). A restore therefore leaves exactly the file's
tombstones, and a file carrying none leaves none.

### What the mark is not

No view lists, counts, sorts or draws a tombstone, and nothing about the ledger's
reads changes with one stored: `listEvents`, `queryEvents`, `countEvents`, the
Activity table, Home's figures and warnings and the Sources counts render exactly
as they do with the store absent. A tombstone naming an event that is not stored
is the ordinary state of every tombstone, not a fault. There is no undo, no list
of deleted entries and no un-delete — #451 files that surface rather than leaving
it in prose.

## Consequences

- **The store, the port and the implementation are three readable facts.**
  `rg -n "deleted-events" apps/web/src/lib/db/client.ts` prints the version
  constant, the store string and the declaration;
  `rg -n "listDeletedEvents|deleteEvents" packages/core/src/ledger/repository.ts
  apps/web/src/lib/db/ledger-repository.ts` prints the port, both methods and the
  implementation; no component or hook imports `dexie` (CONTRIBUTING §5.1,
  §9.1's `check-boundaries.mjs`).
- **The migration is a test, not a claim.**
  `apps/web/src/lib/db/client.test.ts` carries the case "C14 — upgrades a
  version-6 database, keeping a row of each of its seven stores and adding an
  empty deleted-events": it opens a database at version 6, writes one row to
  each of
  that version's seven stores, reopens at the current schema, and finds every row
  intact, `db.verno === 7` and `deleted-events` empty. `STORE_LADDER` reaches
  version 6 for it, which is what ADR-0019 §"Adding a store" step 4 asks for.
- **The deletion's two halves and its refusal are held by one file.**
  `apps/web/src/lib/db/ledger-mutations.test.ts`: "C1 — writes the id and its
  deletedAt and removes the row in one transaction" (one `db.transaction` over
  `[db.events, db["deleted-events"]]`, the row gone, the mark's two keys and its
  clock between the call's own bounds and not the event's `occurredAt`), "C2 — a
  second deletion of the same id writes nothing and keeps the first deletedAt",
  "C3 — a failed removal leaves both stores exactly as they were", and "C10 — an
  account emptied by deletions reads a zero count and keeps its source row and
  key".
- **The producers are held where they are written.**
  `packages/core/src/ledger/merge.test.ts` holds the count split
  ("C4 — writes no event for an id a tombstone holds and counts it skipped, in no
  other count") and the "merges every other incoming row exactly as before a
  tombstone existed" comparison;
  `packages/core/src/chain-state/produce.test.ts` holds both receipt paths
  ("C6 — writes no receipt whose id a tombstone holds on the create path", and
  "C6 — suppresses a replaced receipt and keeps the outflow it would have paired
  with" for the replacement); `apps/web/src/lib/db/csv-import.test.ts` holds both
  dialects against the real store and the parser's own `skipped` beside the
  merge's, so the per-file figure is the sum of both reasons;
  `apps/web/src/lib/db/wallet-receipts.test.ts` ("C6 — writes no receipt whose id
  a tombstone holds when the wallet pass runs again") and
  `apps/web/src/lib/db/wallet-spends.test.ts` ("C7 — writes no outflow whose id a
  tombstone holds when the wallet pass runs again") hold the two "writes nothing"
  cases that replace the two "re-creates" cases ADR-0057's consequences cite, and
  `packages/core/src/chain-state/spend.test.ts` holds the outflow's own ("C7 —
  produceWalletSpendOutflows writes no outflow whose id a tombstone holds and
  leaves every other outflow unchanged").
- **The payload and the swap are held by the backup suite.**
  `apps/web/src/lib/backup/payload.test.ts` (the member's shape, and `[]` for a
  payload that omits it), `apps/web/src/lib/backup/codec.test.ts` (a v3 header
  round-trips and a version past the supported ones is reported), `apps/web/src/lib/backup/assembly.test.ts`
  and `export.test.ts` (the file carries every stored tombstone),
  `apps/web/src/lib/backup/restore.test.ts` ("C12 — restores a version-2 file,
  which carries groups and no tombstones", "C11, C12 — carries tombstones through
  the `.zksats` round trip and writes back exactly the file's", and "C12 — a file
  carrying no tombstones restores its own contents and writes none"),
  `apps/web/src/lib/db/replace.test.ts` ("C19 — opens one read-write
  transaction over all eight stores"), and
  `apps/web/src/lib/db/ledger-repository.test.ts` ("C19 — clear empties the
  tombstones with the events and the groups", and "C8 — reads, counts and pages
  exactly as they do with no tombstone stored").
- **The commands a fresh checkout carries.** `pnpm typecheck` across the
  workspace; `pnpm --filter @zk-sats/core test:unit` and
  `pnpm --filter @zk-sats/web test:unit` for the cases above;
  `pnpm --filter @zk-sats/web test:integration` for
  `apps/web/playwright/activity.spec.ts`'s "C22 — keeps a deleted entry deleted
  across a re-import of the same statement"; `pnpm verify` for the whole tree.
- **The specification lines that stated the old limit are corrected.**
  `docs/design/field-lists/sources.md`'s two `Import report: skipped` rows name
  both reasons the count now carries and the Coinbase row no longer reads
  "always `0` for this dialect"; its §Screen "found at its addresses" row names
  the figure a wallet row counts once an output's receipt is tombstoned, which is
  the stored `utxos.valueSats` sum `apps/web/src/lib/wallet-summary.ts` already
  renders, so no code moves for it, and its §"Chain state" note stops saying the
  next wallet pass writes a deleted outflow back;
  `docs/design/field-lists/activity.md`'s delete row stops saying a re-import
  writes the entry back, its delete-effect row names the tombstone the deletion
  writes in the same transaction, and its reassignment paragraph stops stating
  that a producer pass writes a deleted row back;
  `docs/design/field-lists/settings.md` names the store in the delete-all clearer
  and in the `replaceStores` row, and counts eight stores there;
  `docs/design/glossary.md` states the tombstone under **Deletion**, the member
  under **Backup file**, the sixth store under **Restore**, and both reasons a row
  is skipped under **Import report**.
- **What it costs.** A tombstone is never compacted or expired: one that expires
  is a deletion that does not outlive the producer, which is this change's whole
  subject, so the store grows by one small row per deletion and the backup grows
  by the same. A tombstone is not backfilled for an entry deleted before version
  7 — nothing recorded which row a pre-version-7 deletion removed — so those
  entries can still be written back by a re-import or a rescan.
- **What it does not cover.** No `apps/api` route, response schema or
  `LedgerEvent` field changes: the tombstone is local and travels only inside the
  encrypted payload (ADR-0023, ADR-0020). No surface lists or restores a
  tombstoned entry (#451). No `utxos.linkedEventId` naming a removed receipt is
  cleared, because nothing reads it. And the import report gains no field beyond
  the `skipped` count (ADR-0046).

## Non-goals

- **A surface that lists, restores or un-deletes a tombstoned entry.** #451.
- **Backfilling tombstones for entries deleted before version 7.** Nothing
  recorded which row such a deletion removed, so there is nothing to backfill.
- **Repairing ids that were already dangling** (ADR-0023 R3).
- **A soft-deleted `events` row.** The ledger's reads, counts and export keep
  #169's hard delete.
- **Re-deciding the wallet receipt pass for a tombstoned output** beyond
  suppressing its creation (ADR-0027 Q1, ADR-0032).
- **Compacting or expiring a tombstone.**
- **Clearing a `utxos.linkedEventId` that names a removed receipt.**
