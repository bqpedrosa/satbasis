# ADR-0143: The backup carries the wallet's script type at format version 6

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-30
- Issues: #22
- Adds to: ADR-0020 (payload membership and the format-version rule), ADR-0062
  (a value a predating build cannot parse is refused rather than stripped),
  ADR-0026 (chain state is derived and cleared by restore)
- Reads: ADR-0021 (restore replaces the carried stores), ADR-0128 (an optional
  field on existing rows without a schema bump), `apps/web/src/lib/backup/payload.ts`,
  `apps/web/src/lib/backup/assembly.ts`, `apps/web/src/lib/backup/codec.ts`,
  `apps/web/src/lib/backup/restore.test.ts`,
  `apps/web/src/lib/backup/codec.test.ts`,
  `apps/web/src/lib/backup/payload.test.ts`,
  `apps/web/src/lib/db/source-repository.ts`

## Context

A wallet source stores its public descriptor and now also the declared script
type (`p2wpkh`, `p2sh-p2wpkh` or `p2pkh`) so a legacy or nested segwit account
is rescanned and rederived as itself. A backup carries the stored sources and
their descriptors, but a backup exported at format version 5 carries no script
type. Restoring such a file would lose the declaration and read every restored
wallet as native segwit. A version-5 reader parsing a version-6 payload would
likewise strip an unknown `scriptType` field and silently derive native segwit
addresses for a legacy account — exactly the silent wrong-address outcome
ADR-0062 forbids.

## Decision

1. **Wallet sources in the backup payload carry an optional `scriptType`.**
   `backupSourceSchema` accepts `p2wpkh`, `p2sh-p2wpkh` and `p2pkh`, refuses
   any other value, and leaves the field absent when the file omitted it.
   `readBackupPayload` writes it beside the descriptor from
   `listWalletDescriptors`, defaulting an older stored row to `p2wpkh`.
2. **The backup format version moves from 5 to 6.** `BACKUP_FORMAT_VERSION` is
   6, `SUPPORTED_BACKUP_VERSIONS` includes 6, and the authenticated header
   accepts version 6. A reader that predates this change accepts only versions
   1–5 and refuses a version-6 file as an unsupported version before decrypting
   it, rather than stripping the field and restoring the wrong derivation.
3. **Older files still restore, as native segwit.** A file without the field
   restores its wallet source with no stored `scriptType`; later reads default it
   to `p2wpkh`, the only script type the earlier versions could have derived.
   Restore still replaces the carried stores and clears chain state, so the
   restored wallet rederives from its descriptor and script type.

## Consequences

- `apps/web/src/lib/backup/restore.test.ts` holds the round trip ("carries a
  legacy wallet's script type through export and restore") and the pre-field
  restore ("restores a pre-field backup's wallet as native segwit").
- `apps/web/src/lib/backup/payload.test.ts` holds the field's admitted values
  and the refusal of a script type the contract does not name, and
  `apps/web/src/lib/backup/codec.test.ts` holds the version-6 header and a
  version-5 reader's refusal of it.
- `apps/web/src/lib/backup/assembly.test.ts` holds that a stored legacy
  wallet's `p2pkh` is carried beside its descriptor in the payload.
- No Dexie store or schema version changes: the stored source row gains the
  same optional field ADR-0128 added to row records, defaulting on read.
- ADR-0020's payload membership and version rules stand; this record extends
  their membership by one optional wallet field and bumps the version.

## Non-goals

- Re-encrypting or migrating an existing version-5 file: it restores as native
  segwit, matching its stored source rows' default.
- Changing the KDF, cipher, header framing or restore ordering.
- Carrying chain state in the backup; restore still clears it.
