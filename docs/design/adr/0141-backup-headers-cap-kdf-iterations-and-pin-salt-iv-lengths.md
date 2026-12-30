# ADR-0141: Backup headers cap KDF iterations at 2,000,000 and pin salt and IV lengths

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-30
- Issues: #17
- Reads: ADR-0020 §Header and §Cryptography (the header-acceptance rule and
  the PBKDF2 parameters this record amends), ADR-0021 (validation before
  export, swap or safety copy), ADR-0138 (the unchanged failure vocabulary),
  `apps/web/src/lib/backup/codec.ts`, `apps/web/src/lib/backup/codec.test.ts`
  and `apps/web/src/lib/backup/restore.test.ts`
- Supersedes: ADR-0020 §Header's clause that "A file written with a different
  count still decrypts", for counts above 2,000,000. Every other clause of
  ADR-0020 stands: the container, the version read from the header alone, the
  16-byte salt and 12-byte IV sizes, PBKDF2-HMAC-SHA256 at the 600,000 default,
  AES-256-GCM with the header bytes as additional authenticated data, the
  payload membership and the export name.

## Context

ADR-0020 makes the header's `kdf.iterations` authoritative for decryption
rather than a compiled-in default, so a file written by an older or newer code
version still restores. That clause left the iteration count unbounded: a
crafted or damaged header can ask the reader to run PBKDF2 millions of times
before the AES-GCM tag check proves the file authentic, so validation happens
too late to stop the work. The same header accepted any non-empty `salt` or
`iv` string and only failed later in base64 decoding or the GCM call.

The count is still header-driven for every file the format has produced or
will produce at its default of 600,000 and for the lower test overrides; what
this record adds is an upper bound and exact decoded lengths, decided at the
same header-validation seam before key derivation.

## Decision

1. **`kdf.iterations` is an integer in `1..2,000,000`.** A header above the
   ceiling is rejected during header validation, before any PBKDF2 key
   derivation, and restore reports the existing `corrupt` failure with no store
   written and no safety copy downloaded. The 600,000 default and counts up to
   and including 2,000,000 remain accepted, so the ceiling does not bind any
   export this app writes; it is high enough for future cost updates within
   the format while bounding the work an untrusted header can demand.
2. **`salt` and `iv` must base64-decode to exactly 16 and 12 bytes.** The
   header schema validates both strings, treating undecodable text as a schema
   failure; the field type stays a string, so the header bytes used as AAD and
   the export side are unchanged.
3. **Nothing else in the format moves.** Format versions 1–5 keep restoring,
   the version is still read from the header alone before this validation, a
   version outside 1–5 still reports `unsupported-version`, PBKDF2-HMAC-SHA256,
   the 600,000 default, AES-256-GCM with the header bytes as AAD, the
   `RestoreFailure` vocabulary and the UI copy are unchanged.

## Consequences

- **The upper bound and lengths are held by the backup unit suite.**
  `apps/web/src/lib/backup/codec.test.ts`'s "rejects an iteration count above
  the bound", "accepts the default iteration count", "rejects a salt of the
  wrong length" and "rejects an IV of the wrong length" assert the header
  schema's acceptance and refusal, and the first asserts
  `crypto.subtle.deriveKey` is not called; `apps/web/src/lib/backup/restore.test.ts`'s
  "reports a header above the KDF bound as corrupt" asserts the existing
  `corrupt` failure with no store write and no download.
- **The superseded clause stays printed from its record.** `sed -n '/### Header/,/### Cryptography/p' docs/design/adr/0020-zksats-v1-backup-format.md`
  still prints "A file written with a different count still decrypts" because
  ADR-0020 keeps its bytes; this record is where the 2,000,000 exception is
  found.
- **No format version bump or new failure reason.** `BACKUP_FORMAT_VERSION`
  in `apps/web/src/lib/backup/codec.ts` remains 5 and `RestoreFailure` in
  `apps/web/src/lib/backup/restore.ts` keeps its existing members.

## Non-goals

- **Changing the KDF algorithm, the 600,000 default or the export options.**
  New exports remain PBKDF2-HMAC-SHA256 at 600,000 iterations with a fresh
  16-byte salt and 12-byte IV.
- **Adding a new restore failure or UI copy.** Malformed headers use the
  existing `corrupt` reason and `Settings.backup.restoreErrorCorrupt`.
- **Rewriting ADR-0020.** The log is append-only and this record supersedes
  only the unbounded-count clause of ADR-0020 §Header.
