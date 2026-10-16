# ADR-0019: Dexie schema versions are append-only

- Status: Accepted
- Date: 2026-10-16
- Issues: #101, #108, #138, #147, #149

## Context

`apps/web/src/lib/db/client.ts` is the only module permitted to import `dexie`
(§5.1), and it declares the local ledger's schema. The database is the user's own
record of their bitcoin activity: `events` and `deposits` are the ledger,
`sources` are the wallets and exchanges it was read from, and `strike-keys` is
the read-only exchange key the user opted to keep on this device.

The declaration is therefore not disposable. A version is declared once through
`this.version(n).stores(...)`, and every browser that has opened the database
carries the versions it has been through, so the version a store first appears
under is a fact about data on someone else's device rather than a line in a file.
Returning a version to the pool would mean reaching into a user's database to
change that.

Two changes added a store, and spec #90's own line — "Schema version 1 holds
events and deposits; version 2 adds the price cache" — was stale before either
landed, so no durable source said which number was free. Run 96's
`gather-context` learned that version 3 was taken only from a gitignored run
directory, and stopped for a person to be told (#149).

## Decision

A schema version, once declared, is never rewritten and never released: a change
that adds a store declares the next version, and that declaration repeats every
store the previous version declared beside the new one. The register of declared
versions, and the procedure above, live in
[`docs/design/schema-versions.md`](../schema-versions.md), which is the source a
change reads for the number that is free and the row it adds.

Every bump ships a migration test: open a database at the previous version,
write a row to each store that version declares, reopen at the current schema,
and assert every row survives, the new store exists, and it is empty
(`apps/web/src/lib/db/client.test.ts`).

## Consequences

- The register is current specification and is edited as versions are consumed;
  this record is not, so a later decision that changes the policy supersedes this
  ADR rather than editing it.
- The v4 row is a reservation, not a declaration. #101 declares it and owns the
  row; a change that needs a store it cannot have takes the next free version.
- A rename, a key change or a transform of existing rows is a different decision:
  it needs an `upgrade()` callback that rewrites the rows and an ADR of its own.
  Adding a store needs neither, so a bump stays a declaration, a row and a test.
- Deleting and recreating the database is not available as a migration, because
  it discards the ledger.
- `strike-keys` holds the exchange key in plaintext. Whether that is acceptable is
  a separate decision about a credential, held for a maintainer in #150; this
  record decides only that the store's version is append-only.
