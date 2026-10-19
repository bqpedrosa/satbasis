# ADR-0024: Storage durability and the backup-age warning

- Status: Accepted
- Date: 2026-10-19
- Issues: #100, #90

## Context

The ledger, the sources, the stored Strike keys and the preferences live only in
this browser (ADR-0020). Two consequences were left open. First, the browser may
evict the origin's storage — Safari clears it after roughly seven idle days —
and the app neither asked the browser to keep it nor told the user the risk.
Second, the Home warning about a stale backup was rendered from a fabricated
constant in `apps/api`, so it described no backup the user had made.

The user also had no signal when a write failed. `localStorage` and IndexedDB
fail the same way for the user — the write did not happen — and a full quota or
a blocked origin is exactly the moment the data is most at risk.

## Decision

### Persistence is requested once, after the first successful user write

`navigator.storage.persist()` is requested after the first write a user causes:
a CSV import, a pairing or classification, a source added or removed, a key
opt-in, an export, a restore, or the display-currency preference. It is not
requested on mount, from demo-fixture seeding, or from a Settings control — none
of those is the moment the user has committed data worth keeping.

The request is recorded in its own `localStorage` key,
`zk-sats.storage-persist-asked`, before the request settles. A refusal is
therefore not retried on every later write, and `navigator.storage.persisted()`
being true skips the request entirely, because a browser that already keeps the
origin needs no second ask. The flag is device state: it is deliberately outside
`backupPreferencesSchema`, so it never enters a `.zksats` file and the payload
schema stays as ADR-0020 fixed it. A restore does not restore the flag from the
file, though a restore can itself be the successful write that triggers the one
request.

Delete-all clears the flag through the existing local-data clearer registry, so
a user who wipes their data is asked again rather than inheriting a stale
"already asked". Delete-all itself is not the first successful write: clearing
is not committing data.

A refused or rejected request is silent. No modal, no error state, no toast, and
no write is reported as failed because of it. The trust copy states the risk
instead: the browser may clear this storage, and the exported file is what
survives.

### A failed write is surfaced where it happened

Every write a user can reach reports a storage failure inline at the control
that triggered it, in one shared message with no quota-specific variant: CSV
import, pairing and unpairing, classification, source add and remove, key
opt-in, restore, delete-all, and the display-currency preference. The surface is
the existing per-hook `error: boolean` convention; no toast or app-wide banner
is introduced. The restore keeps its four reason-specific messages and reports a
store failure as `restoreErrorFailed`; ADR-0021's rule that a post-commit
preferences failure is not a failed restore stands.

Disposable cache writes are the exception: a failed price-cache write must never
surface, because it costs a refetch and nothing else. That write arrives with
#101, and this record fixes the rule it must follow.

### The backup-age warning is computed web-side

Home derives the warning from `getPreferences().lastBackupAt` and the local
`events` store, reusing `PortfolioWarning`, `PortfolioWarnings` and the existing
`Portfolio.warnings.backupAge` copy and its `/settings` target. `apps/api` no
longer emits a `backupAge` warning, and the MSW portfolio factory no longer
fabricates one (ADR-0013, ADR-0017).

The threshold is three days or older, exported once as
`BACKUP_AGE_WARNING_DAYS` beside `getBackupAgeDays`, which both Home and Settings
use. Three days is half of Safari's roughly seven-day idle eviction window, so
the nudge lands before an idle stretch can take the data. A future time clamps to
zero and does not warn.

A `null` last-backup time is a distinct warning with its own copy, not a zero-day
count: "no backup yet" and "old backup" call for different actions. Neither
warning renders while the ledger is empty, so a first-run user is not nagged
about data they have not entered.

### The trust copy claims encryption for the file only

Live browser storage is not encrypted; only the exported `.zksats` file is,
under the passphrase-derived key ADR-0020 fixes. The trust card and the backup
card say so, and the trust card states the eviction risk that the silent
refusal leaves unaddressed. Encrypting live storage is not this change: the copy
states the truth, and making it false would be a separate decision.

## Consequences

- No store, index or Dexie version is added; the flag lives in `localStorage`,
  so `db.verno` stays 3 and `docs/design/schema-versions.md` gains no row
  (ADR-0019).
- The `.zksats` payload, the restore ordering and the backup format are
  unchanged.
- A browser that refuses persistence is tolerated, not reported; the risk is
  carried by copy rather than by a control the user cannot act on.
- The price cache's future write carries a rule it must honour, not an
  implementation this change could add.
- The backup-age warning now has a local producer, so Home's warning is only as
  fresh as the preferences store, which the export and the restore both update.
