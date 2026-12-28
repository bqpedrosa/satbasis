# ADR-0138: The backup export is named satbasis and legacy zksats still restores

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-28
- Issues: #794
- Reads: ADR-0020 §§Container and File name (the header-read rule and the
  superseded export-name clause), ADR-0021 (restore ordering and the safety
  copy), `apps/web/src/lib/backup/export.ts`,
  `apps/web/src/lib/backup/export.test.ts`,
  `apps/web/src/lib/backup/restore.test.ts`,
  `apps/web/src/app/(app)/settings/_components/backup-card.tsx`,
  `apps/web/messages/en.json`, `apps/web/playwright/settings.spec.ts`,
  `docs/design/field-lists/settings.md` §Backup and §Trust,
  `docs/design/field-lists/sources.md`, `docs/design/glossary.md` and
  `README.md`
- Supersedes: ADR-0020 §File name's clause that the export is named
  `zk-sats-backup-<yyyy-mm-dd>.zksats`. Nothing else in ADR-0020 is edited or
  superseded: the container, header, cryptography, payload membership and the
  rule that the version is read from the header alone still stand.

## Context

ADR-0020 fixed the export name as `zk-sats-backup-<yyyy-mm-dd>.zksats` at a
time when the product was branded zk-sats. The app, copy and package namespace
now carry the satbasis name, so a new backup still named `.zksats` contradicts
the name the product presents to a person. The extension is not read by
restore: ADR-0020 §Container has the reader parse the four-byte length and the
header JSON and take the version from the header alone, never from the file
name. Renaming the export therefore changes no file format, version or payload
byte; existing `.zksats` files keep restoring from the same bytes.

## Decision

1. **New exports are named `satbasis-backup-<yyyy-mm-dd>.satbasis`.** The date
   is taken in UTC from the header's `exportedAt`, as before. This is the one
   filename seam, `backupFileName(exportedAt)` in
   `apps/web/src/lib/backup/export.ts`, and restore's safety copy flows through
   it too.
2. **Restore accepts both `.satbasis` and legacy `.zksats` files.** The restore
   file input's `accept` list names both extensions; restore itself still takes
   the file's bytes and reads the format version from the authenticated header,
   never from the filename, so the same bytes restore identically under either
   name.
3. **Refusal, version and cryptography rules are unchanged.** Corrupt,
   truncated or schema-invalid files still report `corrupt`, wrong passphrase
   or tampering still reports `unreadable`, unsupported future versions still
   report `unsupported-version`, and no refused restore writes a store or
   triggers a safety download. Payload membership, format versions 1–5,
   PBKDF2-HMAC-SHA256 and AES-GCM remain ADR-0020's.
4. **Current copy names `.satbasis` and legacy `.zksats` where restore is
   described.** Settings trust/backup copy, the Strike-key privacy copy, the
   current field lists, the glossary and `README.md` describe `.satbasis` as
   the exported format and legacy `.zksats` as still accepted; the
   secret-isolation wording still never claims the descriptor or key is
   transmitted.

## Consequences

- **The superseded clause stays printed from this tree.** `sed -n '/### File
  name/,+3p' docs/design/adr/0020-zksats-v1-backup-format.md` still prints the
  `.zksats` export name because ADR-0020 is not edited; this record is where
  the correction is found.
- **The export name is held by the backup unit suite.**
  `apps/web/src/lib/backup/export.test.ts` asserts
  `satbasis-backup-2023-11-14.satbasis` from `backupFileName` and `createBackup`
  with the header's `exportedAt` unchanged, and
  `apps/web/src/lib/backup/restore.test.ts` restores the same bytes under both
  filename extensions to the same state and refuses corrupt files under both.
- **The browser flows hold the name and both restores.**
  `apps/web/playwright/settings.spec.ts` asserts the exported and safety-copy
  filename pattern and restores both a `.satbasis` and a legacy `.zksats` file.
- **The specification and public copy agree.** `docs/design/field-lists/settings.md`,
  `docs/design/field-lists/sources.md`, `docs/design/glossary.md` and
  `README.md` describe `.satbasis` exports with legacy `.zksats` restore.
- **No accepted record is edited.** This record and its index row are the only
  additions under `docs/design/adr/`; ADR-0020 keeps its bytes.

## Non-goals

- **Renaming the container format, versioning or cryptography.** ADR-0020
  §§Container, Header, Cryptography and Payload membership are untouched.
- **Making restore inspect or reject a filename.** Restore reads the version
  from the header alone, so `.zksats` files remain first-class restore inputs.
- **Rewriting `.zksats` in earlier accepted ADRs.** The log is append-only and
  this record supersedes only ADR-0020's §File name clause.
