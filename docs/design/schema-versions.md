# Schema versions

The register of the local Dexie schema's versions, and the procedure a change
follows to add a store. `apps/web/src/lib/db/client.ts` declares the schema;
[adr/0019](adr/0019-append-only-schema-versions.md) decides that the versions are
append-only and why.

The register is current specification and is maintained by the change that
consumes a version. The ADR is a dated decision and is not edited.

## Register

| Version | Stores declared | Added by |
| --- | --- | --- |
| 1 | `events`, `deposits` | #108 |
| 2 | `sources` | #138 |
| 3 | `strike-keys` | #147 |
| 4 | `addresses`, `utxos` | #182 |
| 5 | `transfer-groups` | #244 |

A version is declared once. A change that has to change what a *declared* version
holds is a data migration, not a bump — see ADR-0019.

## Adding a store

1. Take the next version from the register above and declare it through a named
   constant, so the current version reads from the code.
2. Declare that version's `stores()` object: every store the previous version
   declared, repeated unchanged, plus the new one. `client.ts` holds the
   declarations to extend.
3. Add the row to the register, naming the change that declares it.
4. Ship a migration test: open a database at the previous version, write a row to
   each store that version declares, reopen at the current schema, and assert
   every row survives, the new store exists, and it is empty —
   `apps/web/src/lib/db/client.test.ts` holds the three that exist.
