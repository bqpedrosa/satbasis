# ADR-0144: The backup carries a taproot script type at format version 7

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-30
- Issues: #23
- Adds to: ADR-0143 (the backup carries the wallet's script type at format
  version 6), ADR-0020 (payload membership and the format-version rule),
  ADR-0062 (a value a predating build cannot parse is refused rather than
  stripped), ADR-0026 (chain state is derived and cleared by restore)
- Reads: ADR-0021 (restore replaces the carried stores), ADR-0128 (an optional
  field on existing rows without a schema bump),
  `apps/web/src/lib/backup/payload.ts`,
  `apps/web/src/lib/backup/codec.ts`,
  `apps/web/src/lib/backup/assembly.ts`,
  `apps/web/src/lib/backup/payload.test.ts`,
  `apps/web/src/lib/backup/codec.test.ts`,
  `apps/web/src/lib/backup/assembly.test.ts`,
  `apps/web/src/lib/backup/restore.test.ts`

## Context

ADR-0143 added an optional `scriptType` to a backup wallet source, admitting
`p2wpkh`, `p2sh-p2wpkh` and `p2pkh` at format version 6. Taproot accounts now
derive BIP86 `p2tr` addresses and store `scriptType: "p2tr"` beside their
descriptor. `backupSourceSchema` admits the contract's `SCRIPT_TYPES`, which now
includes `p2tr`. Because the payload's admitted script types widen, ADR-0020's
format-version rule, as applied by ADR-0143, moves the format to version 7: a
reader that predates this change accepts only versions 1–6 and refuses a
version-7 file at its header as an unsupported version before decrypting it.

## Decision

1. **The backup payload's admitted wallet script types include `p2tr`.**
   `backupSourceSchema` continues to admit `z.enum(SCRIPT_TYPES)`:
   `p2wpkh`, `p2sh-p2wpkh`, `p2pkh` and `p2tr`, refusing any value the contract
   does not name. `readBackupPayload` and restore round-trip `p2tr` beside the
   descriptor.
2. **The backup format version moves from 6 to 7.** `BACKUP_FORMAT_VERSION` is
   7, `SUPPORTED_BACKUP_VERSIONS` includes 7, and the authenticated header
   accepts version 7. A reader that predates this change accepts only versions
   1–6 and refuses a version-7 file as an unsupported version before decrypting
   it.
3. **Older files still restore, as before.** A version-6 file carries its
   `p2pkh`, `p2sh-p2wpkh` or `p2wpkh` script type unchanged, and a file without
   `scriptType` still reads as `p2wpkh`. Restore still clears chain state, so a
   restored taproot wallet rederives its BIP86 addresses on its next scan.

## Consequences

- `apps/web/src/lib/backup/payload.test.ts` holds the admitted value and the
  refusal of a script type the contract does not name ("carries a taproot
  wallet's script type and refuses an unknown one").
- `apps/web/src/lib/backup/codec.test.ts` holds the version-7 header and a
  version-6 reader's refusal of it ("writes a v7 header a reader predating v7
  refuses").
- `apps/web/src/lib/backup/assembly.test.ts` holds that a stored taproot
  wallet's `p2tr` is carried beside its descriptor in the payload ("carries a
  taproot wallet's p2tr beside its descriptor").
- `apps/web/src/lib/backup/restore.test.ts` holds the taproot round trip
  ("carries a taproot wallet's script type through export and restore") and the
  pre-field restore ("restores a pre-field backup's wallet as native segwit").
- No Dexie store or schema version changes: the stored source row already
  carries `scriptType` and only gains an admitted value.
- ADR-0143's version-6 decision stands for its files; this record widens the
  admitted value and bumps the version.
- ADR-0020's payload membership and version rules stand.

## Non-goals

- Re-encrypting or migrating existing version-6 files: they restore as they
  were.
- Changing the KDF, cipher, header framing or restore ordering.
- Carrying chain state in the backup; restore still clears it.
