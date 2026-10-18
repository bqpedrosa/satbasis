# ADR-0020: The `.zksats` v1 backup format

- Status: Accepted
- Date: 2026-10-16
- Issues: #90, #98

## Context

The user's ledger, sources, opt-in exchange keys and preferences live only in
this browser, in IndexedDB and `localStorage`. Clearing the browser destroys
them. Spec #90 requires an export the user can keep, encrypted so the file is
safe wherever it is stored, and restore (#99) has to be able to read it back.

The format is hard to change once a file exists in the world: a user may hold a
backup for years, produced by a code version that no longer exists. It also
carries credentials — the opt-in Strike key and the wallet descriptor — so its
cryptography has to be decidable now, not improvised at restore time. Spec #90
names this format and its KDF parameters as a decision that warrants a record.

## Decision

### Container

A `.zksats` file is a byte string:

```
[uint32 big-endian header length][header JSON, UTF-8][AES-256-GCM ciphertext]
```

The version is read from the header alone, never from the file name. A reader
parses the four-byte length, slices that many bytes, and parses the header JSON;
anything else is not a v1 file. The ciphertext follows the header and its
GCM tag is appended by WebCrypto.

### Header

```json
{
  "version": 1,
  "kdf": { "id": "PBKDF2-HMAC-SHA256", "iterations": 600000 },
  "salt": "<base64, 16 bytes>",
  "iv": "<base64, 12 bytes>",
  "exportedAt": 1760000000000
}
```

- `version` is the format version, `1` today.
- `kdf.id` names the key-derivation function and its hash.
- `kdf.iterations` records the count actually used, so the parameters are
  authoritative for decryption rather than a compiled-in default. A file written
  with a different count still decrypts.
- `salt` and `iv` are base64. A fresh 16-byte salt and a fresh 96-bit (12-byte)
  IV are generated per export.
- `exportedAt` is the export time in epoch milliseconds. It is what restore
  reports as the backup's age (#99), rather than the restore time.

### Cryptography

- The key is derived with PBKDF2-HMAC-SHA256 at **600,000** iterations (the
  OWASP 2023 recommendation for PBKDF2-HMAC-SHA256), over the passphrase and the
  header's salt. `encryptBackup` takes an optional iteration override so a test
  can run cheaply; the header records the value used.
- The payload is encrypted with AES-256-GCM under the header's IV.
- The **header bytes** are passed as additional authenticated data. Any change
  to a header field — including `exportedAt` and a KDF parameter — fails the tag
  check, so the KDF cannot be downgraded by editing the file.
- The derived key is never exported from the crypto layer and only a passphrase
  string is accepted. There is no PIN-derived or keyless derivation.

### Payload membership

The plaintext payload is a JSON object:

- `events`: every stored `LedgerEvent`, composed from core's `ledgerEventSchema`.
- `deposits`: every stored `StrikeCsvDeposit`, composed from core's schema.
- `sources`: every stored `Source`, plus the wallet `descriptor` where the
  source has one. The list read still withholds the descriptor; the export reads
  it through `SourceRepository.listWalletDescriptors`.
- `strikeKeys`: the persisted key for each `strike-api` source the user opted in
  for, as `{ sourceId, key }`. No key is written for a source that did not opt
  in.
- `preferences`: the preferences store as at export time (`currency`,
  `lastBackupAt`).

The price cache is **never** in the payload, by construction: the payload
schema declares no price member and the export reads no price store.

### File name

The export is named `zk-sats-backup-<yyyy-mm-dd>.zksats`, the date taken in UTC
from `exportedAt`.

### What this record does not decide

The restore-atomicity rule — how a restore swaps the stores without leaving a
half-restored database — belongs to #99's own record. This record fixes only the
format the export writes and a restore consumes.

## Consequences

- A backup is self-describing: a reader needs the file and a passphrase, not the
  code version that wrote it.
- A future format change is a new version number and, if it cannot be read by a
  v1 reader, a new ADR. The version lives in the header so a reader can refuse
  what it does not understand.
- The backup module lives in `apps/web` (WebCrypto is a platform API), not in
  `packages/core`, which stays platform-free (ADR-0004). The payload composes
  core's domain schemas rather than mirroring them (ADR-0006).
- The export adds no Dexie store, so no schema version is taken (ADR-0019).
- The passphrase is a function argument at the backup seam and is never a query
  or mutation variable, so it cannot reach the TanStack caches (§7.6).
