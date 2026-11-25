# ADR-0075: A statement record is carried, not derived

- Status: Accepted
- Date: 2026-11-25
- Issues: #162
- Reads: `packages/core/src/ledger/statement.ts` (the row's schema),
  `packages/core/src/ledger/repository.ts` (the port),
  `apps/web/src/lib/db/client.ts` (version 8 and the `statements` store),
  `apps/web/src/lib/db/csv-import.ts` (the write, inside the file's
  transaction), `apps/web/src/lib/db/statement-repository.ts` (the adapter),
  `apps/web/src/lib/backup/payload.ts` and `codec.ts` (the member and format 4),
  `apps/web/src/lib/db/replace.ts` (the restore's swap),
  `apps/web/src/lib/sources-store.ts` (the removal cascade),
  `apps/web/src/hooks/use-source-statements.ts` (the read),
  `apps/web/src/app/(app)/sources/_components/source-statements-dialog.tsx` (the
  surface), `docs/design/schema-versions.md` (the version 8 row) and
  `docs/design/field-lists/sources.md` (the elements)
- Supersedes: none. Reconciles ADR-0023's deferred *Shape 3* sketch by name, in
  §Decision 6.

## Context

`CsvImportReport` is built per file, rendered once inside the import dialog and
then dropped. Only the events survive, each with a `sourceLabel` snapshot, so
nothing records that a file ever landed: a source that has received a year of
statements is indistinguishable on the Sources screen from one that has received
none, and the questions a user asks after the dialog closes — "did September
land?", "which file held the row that would not read?" — have no answer.

Two things cannot be built the obvious way.

- **A count is not stored.** ADR-0046 refuses a figure the view can derive, and
  the per-source entry count already exists as `useSourceEventCount`, derived at
  read from the ledger. That stays the only count of entries.
- **A statement's rows and an account's entries today are different numbers.**
  ADR-0057 lets a person move an entry to another account and ADR-0062 leaves a
  tombstone when one is deleted, so a stored "rows imported" would be falsified
  by either. The record therefore stores the file's own facts and the rows it
  could not read, and refuses per-file row counts.

The record is provenance of a user action, so it is not derived state: nothing
can reconstruct which file landed after the fact. That is why it travels in the
backup rather than being cleared by a restore the way derived chain state is
(ADR-0026).

## Decision

### 1. The six fields, and each one's rule

`StatementRecord` lives in `packages/core/src/ledger/statement.ts` beside
`deletedEventSchema`, composed by `apps/web`, and declared by
`statementRecordSchema` with `packages/core` gaining no Dexie, DOM or browser
dependency (ADR-0004, ADR-0006, ADR-0016).

| Field | Type | Rule |
| --- | --- | --- |
| `sourceId` | string, non-empty | The account the file landed in. It is the first half of the key and the only account reference the record carries. |
| `fileName` | string, non-empty | The file's name as the browser gave it. The second half of the key. |
| `format` | `"strike"` \| `"coinbase"` | The parser that read the file. A record declaring any other value is refused by the schema, on write and on the backup payload's parse alike, rather than defaulted (ADR-0035). |
| `importedAt` | integer, epoch ms | The submission's `now` — the same instant `Source.lastSyncedAt` advances to. A re-import moves it forward; it is never read off the file's own dates. |
| `period` | `{from, to}` \| null | The earliest and latest `occurredAt` among every row the file produced — its events **and** its Strike deposits (ADR-0003 keeps a deposit out of the ledger, but it is a parsed row carrying a date). `from <= to`; a period that ends before it starts is refused. It is `null` only when the file produced no row carrying a date, so an all-deposit file is not the "landed and produced nothing" record. |
| `unrecognisedRows` | `CsvImportUnrecognisedRow[]` | Every row the parser could not read, verbatim: `line`, `raw`, `reason`. The out-of-scope/not-read class is derived on read through `csvImportRowClass` (ADR-0045). |

A row the merge skipped because a `deleted-events` tombstone holds its id
produced no event too, but it has no reason code and is a `skipped` count of the
import report, not an unrecognised row: it is not stored (ADR-0062, ADR-0046).

### 2. The key is `[sourceId+fileName]`, and it has two consequences

The store is keyed by the pair, with no secondary index. A `[sourceId]` index
would be write cost for a store this size, and the read is the whole store
filtered by account, the way `useSourceEventCount` filters the ledger.

- **Re-importing a file updates that one record.** The duplicate path is the
  ordinary one (ADR-0014), and a screen listing one row per import attempt would
  be mostly duplicates. The newer parse wins every field, including
  `unrecognisedRows`, which is replaced rather than unioned.
- **Two files of one name in one account collapse to the later one.** That is
  the price of the key the ticket chose, and it is stated here rather than
  discovered: two exports saved under the same name are one file as far as this
  record is concerned. Two accounts naming one file are two records, because
  `sourceId` is the other half of the key.

### 3. No count of any kind

The record stores no `imported`, `updated`, `duplicated` or `skipped` figure and
no total of its unrecognised rows. Every figure the surface shows for the
account is derived at read — the entries from the ledger through
`useSourceEventCount`, the row classes from the rows rendered (ADR-0045,
ADR-0046, ADR-0057, ADR-0062). The two figures are named apart in the copy for
exactly that reason: a delete or a reassignment changes one and never the other.

### 4. Written inside the file's own transaction

`importStatementCsv` writes the record through `statementRepository.saveStatements`
inside the `db.transaction("rw", db.events, db.deposits, db.statements, …)` that
writes that file's events and deposits, before the transaction returns. A file is
stored whole with its record or not at all: a record write that fails takes that
file's events and deposits with it, and the refusal is the one that is true of
what survived (ADR-0024, ADR-0028). A re-import of the same file writes a new
record in the same transaction, so a file whose every row was a duplicate still
leaves a record of having landed.

### 5. Carried in the backup, under format version 4

`backupPayloadSchema` gains `statements: z.array(statementRecordSchema).default([])`,
beside `groups` and `deletedEvents`; `BACKUP_FORMAT_VERSION`, the header's version
union and `SUPPORTED_BACKUP_VERSIONS` rise to 4 together; `readBackupPayload`
reads the store through `BackupDeps.statements`; and `replaceStores` clears and
writes the member in the one transaction that replaces the other stored rows
(ADR-0020, ADR-0021).

A restore therefore replaces rather than merges: a v3 file, whose payload has no
`statements` member, restores this device's records empty instead of leaving them
behind, and the safety copy exported before the swap carries them. A restore that
emptied the record would show a full ledger beside "no statements received".

The refusal is the mechanism this log has used since tombstones took version 3
(ADR-0062): a reader that predates version 4 does not admit 4 in its header's
version union, so `readVersion` reports a version and `restoreBackup` refuses it
as `unsupported-version` before `decryptBackup` can reach an unknown member.

### 6. ADR-0023's *Shape 3* sketch is reconciled by name

ADR-0023 D1 sketched a per-statement record as `fileName`, `period`, `rowCount`,
`unreadableCount`, a store and a payload member, while defining no field and
taking no version; its §Rejected alternatives named "a per-statement field
specification that does not exist yet". This record is that specification, and it
disagrees with the sketch deliberately:

- **`rowCount` and `unreadableCount` are dropped.** Both are the counts ADR-0046
  refuses and ADR-0057's reassignment and ADR-0062's tombstone falsify. The rows
  themselves are kept in `unrecognisedRows`, and their two classes are derived on
  read (ADR-0045).
- **`format` and `importedAt` are added.** The screen must name which dialect
  landed, and it must answer when — neither is derivable after the import.
- **No `sourceLabel` snapshot is carried.** `sourceId` is the key's first half;
  the surface names the account from the stored `sources` row it opened, and a
  second copy of a label the design already keeps in one place would drift with
  no reader.

### 7. The store takes the register's next free version

`docs/design/schema-versions.md`'s top row is 7 at this change's base, so the next
version is **8** — version 7's eight stores repeated unchanged plus `statements`,
with no `upgrade()` because nothing existing is rewritten (ADR-0019,
`docs/design/schema-versions.md` steps 1–4). #101's `prices` store is unlanded; if
it lands first, the same rule gives this store 9 and no number is skipped. A
number taken early would be a hole a later, lower declaration could not fill.

### 8. A removed source takes its records with it

`removeSource` in `apps/web/src/lib/sources-store.ts` forgets the account's
statement records beside the stored key and before the source row goes, so no
stored record resolves to a missing source (ADR-0023 D3's "nothing dangles").
Without the cascade, an import whose every row was a duplicate — a record and no
event — would leave a record whose account was removable at zero entries, and
deleting a record independently of its rows is out of scope. The removal still
refuses while the account owns events, and writes no event itself.

### 9. The read is a query key, invalidated where its store changed

`QUERY_KEYS.statements` keys the read by account, `useSourceStatements` models the
same checking/failed/settled states `useSourceEventCount` does, and an import that
committed a file's transaction invalidates `statements.all` — on success and on
the `partial` refusal alike, and never when nothing was written. A refusal that
discarded the account this submission created moves nothing, because the cascade
removed the records with the row. The removal in §8 invalidates the same key. The
seam asserts a `queryKey`, never a call count (ADR-0054).

## Consequences

- **A source can answer what it holds.** The Sources screen's per-row action
  opens the account's statements — file, format, period, when it landed, and the
  rows it could not read under their line and translated reason — beside one
  figure for the entries attributed to it today, named apart from the record's
  own rows.
- **Three states are told apart.** An account holding entries and no record
  (a v3 restore, an entry moved here) reads `Sources.statements.withoutRecord`; a
  wallet reads `Sources.statements.wallet`, which names the scan as its cause; an
  account that received nothing reads `Sources.statements.empty`. A read that has
  not settled, or has failed, renders its own state and its own retry.
- **The record outlives the dialog.** A delete or a reassignment leaves it as it
  is; only a re-import of the same file changes it. Delete-all and the removal of
  its account clear it, and a restore replaces it from the file's member — a v3
  file restores it empty (§5).
- **A predating reader refuses a v4 file rather than strip the member**, and a v3
  file restores this device's records empty.
- **Evidence.** `packages/core/src/ledger/statement.test.ts` holds the schema's
  refusals; `apps/web/src/lib/db/client.test.ts` opens a version-7 database at 8
  with every stored row preserved and `statements` empty;
  `apps/web/src/lib/db/csv-import.test.ts` holds the write, the rollback, the
  key's two consequences, the period's bounds and the record's own key set;
  `apps/web/src/lib/backup/payload.test.ts`, `assembly.test.ts` and
  `restore.test.ts` hold the member, the default and the v4/v3 restores;
  `apps/web/src/lib/db/replace.test.ts` and
  `apps/web/src/lib/local-data.test.ts` hold the clear;
  `apps/web/src/lib/sources-store.test.ts` holds the cascade;
  `apps/web/src/hooks/use-source-statements.test.tsx`,
  `use-source-intake.test.tsx` and `use-remove-source.test.tsx` hold the key and
  its invalidations; `source-statements-dialog.test.tsx` holds the two figures
  and the three no-record states; and `apps/web/playwright/sources.spec.ts` holds
  the surface across a reload and the unreadable rows after the dialog closes.
