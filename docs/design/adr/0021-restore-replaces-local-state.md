# ADR-0021: Restore replaces local state in one transaction

- Status: Accepted
- Date: 2026-10-18
- Issues: #99, #90

## Context

ADR-0020 fixes the `.zksats` v1 container an export writes and a restore reads,
and it explicitly leaves one rule to this change's own record: how a restore
swaps the stores without leaving a half-restored database. The file may be years
old and its contents may contradict everything stored in the browser, so restore
has to decide what happens to data the file does not carry, what a failure
leaves behind, and which value the reported backup age comes from.

## Decision

### A restore replaces local state

Restore is not a re-import. `mergeImportedEvents` (ADR-0014) applies
source-owned fields to a stored event and keeps local-owned ones; restore does
nothing of the kind. Every `events`, `deposits` and `sources` row and every
`strike-keys` row the file carries is written as it stands, and every stored row
the file omits is gone. `type`, `classification`, `basisProvenance`, `note`,
`counterparty`, `pairingStatus`, `pairedEventId` and `updatedAt` come from the
file, not from the database being replaced. A merge could not produce the
deep-equal the acceptance criterion asks for on a non-empty database, and the
automatic pre-restore export exists precisely because the current data is about
to be discarded.

### Validation, then export, then the swap, then the preferences

The order is fixed:

1. Frame the header and read its `version`; a version other than `1` is refused.
2. Validate the header, decrypt with the header's KDF parameters and validate
   the whole payload against the schemas in memory. Nothing is written.
3. Export the current data and download it.
4. Replace all four stores.
5. Apply the preferences.

Steps 1 and 2 write nothing, so a corrupt, truncated, tampered, schema-invalid
or wrongly-decrypted file leaves the existing ledger, deposits, sources and
stored keys exactly as they were. The safety copy is produced after validation
and before the first write: handing the user an export of data that will not be
replaced is a side effect nobody asked for.

### The safety copy uses the passphrase just entered

The automatic export is encrypted with the passphrase the user typed to open the
file being restored; no second passphrase is requested. CONTRIBUTING §5.4
requires anything that leaves the browser as a backup to be encrypted with a
passphrase-derived key, spec #90 requires the export to happen automatically,
and the only passphrase in hand is that one. The restore dialog states the
consequence: the safety copy opens with the same passphrase, so a forgotten
passphrase loses both files. The safety copy does not write `lastBackupAt`; the
restore writes that field from the header immediately afterwards, and a restore
that fails before the swap must not leave the preference changed.

### The swap is one transaction over the four stores

`apps/web/src/lib/db` is the only module permitted to import Dexie
(CONTRIBUTING §5.1), and the repository ports cannot express the swap: there is
no cross-store transaction among them, and `DepositRepository` has no `clear`.
So `lib/db` exposes one store-level operation, `replaceStores`, that opens a
single `db.transaction("rw", …)` over `events`, `deposits`, `sources` and
`strike-keys`, clears them and writes the payload inside that transaction. A
write that fails part-way aborts the transaction, and every store returns to its
pre-restore contents, including rows the swap had already cleared, so no
half-restored database is reachable.

The wallet descriptor rides on the `sources` row, as it does at rest, and a
source whose file carries no descriptor has none afterwards; the omitted side
loses. A stored Strike key is written only for the sources the file names.

### Preferences are applied after the transaction commits

Currency and `lastBackupAt` live in `localStorage`, outside the Dexie
transaction, so they are applied after it commits. The payload's `currency`
becomes the active currency — the file wins over the current preference — and
`lastBackupAt` comes from the header's `exportedAt`, not from the payload's
value and not from the restore time, so the card reports the age of the file
that was restored. The locale cookie and the theme are untouched because neither
is in the payload. A preferences write that fails after a committed swap leaves
the restored stores with the previous preferences; it does not roll the swap
back and it does not report the restore as failed, so a restore is not one
atomic unit and this record says so instead of implying otherwise.

### A future format version is refused in its own words

The version is read from the header alone, ahead of the header schema. A file
declaring a version other than `1` is refused before decryption with a message
distinct from the corrupt-file message: telling the user their file is damaged
when it is merely newer is wrong, and ADR-0020 gives the reader the right to
refuse what it does not understand.

### No schema version is taken

Restore adds no store and no `upgrade()`. `db.verno` stays `3`, the price cache
is neither read nor written, and `docs/design/schema-versions.md` gains no row
(ADR-0019). Consuming a version here would be a breach.

## Consequences

- A restore is destructive by design; the automatic export is the only recovery
  path, and it is encrypted with the passphrase the user already knows.
- The four-store swap is a store-level operation rather than a port operation. A
  port that owns a transaction would supersede this record.
- A failure after the transaction commits can leave new stores with old
  preferences; the boundary is stated here rather than implied away.
- The price cache is not part of a restore: the file excludes it and its store,
  reserved at v4, is neither read nor written, so a restored browser refetches
  prices rather than carrying them across.
