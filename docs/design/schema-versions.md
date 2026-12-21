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
| 6 | none — version 5's seven stores repeated, plus a transform that takes the derived figure onto every stored `wallet-spend` outflow, whatever its stored `pairingStatus`, and `sats` is the only field it writes; the `paired` guard the upgrade carried was removed because no database is stored below version 6, so no row reached it (#353) | #264 |
| 7 | `deleted-events` — version 6's seven stores repeated unchanged, plus one store keyed by `id` holding the removed event's id and the deletion's `deletedAt`, and nothing else at the version; no upgrade runs and no stored row is rewritten, because a database below version 7 has no tombstone to migrate. ADR-0062 decides the store, the port and the payload member beside it. The same store's rows also carry the delete-captured provenance fields `occurredAt`, `type`, `sats`, `sourceLabel` and `description` (optional, absent on legacy rows, copied from the removed row at delete time) without taking another Dexie version — existing store rows gain fields, with no new store, index or upgrade (ADR-0128) — retained without expiry or backfill, and rendered by the read-only Deleted entries list on Settings | #421, #719 |
| 8 | `statements` — version 7's eight stores repeated unchanged, plus one store keyed `[sourceId+fileName]` holding the file's name, the dialect that parsed it, the instant it landed, the `{from, to}` bounds of the rows it produced and every row it could not read, and no count; no secondary index and no upgrade, because nothing existing is rewritten. ADR-0075 decides the store, the record's fields and the payload member beside it | #162 |
| 9 | `prices` — version 8's nine stores repeated unchanged, plus one store keyed by `currency` holding the series the relay answered, the instant it was fetched and the timestamp of the spot head it appended (`null` when it appended none); no upgrade runs and no stored row is rewritten, because a database below version 9 has no price row to migrate | #101 |
| 10 | `coverage` — version 9's ten stores repeated unchanged, plus one store keyed by `id` (`` `${walletId}:${chain}` ``) and indexed by `walletId`, holding one claim per wallet and chain: the instant the last walk that covered that chain's range ran; no upgrade runs and no stored row is rewritten, because a database below version 10 has no coverage claim to migrate. ADR-0084 decides the store, the claim it carries and the surfaces that read it | #216 |
| 11 | `reconciliations` — version 10's eleven stores repeated unchanged, plus one store keyed `sourceId` holding what the last check of a Strike account compared and found: the instant, the app's sats, the host's `current`/`pending`/`reserved`/`outgoing`/`available`, the Stack `{name, sats}` pairs and each `COMPLETED` deposit's `{id, amount, currency}` strings, and nothing a visit can derive (ADR-0046, ADR-0085); no secondary index and no upgrade, because nothing existing is rewritten | #482 |
| 12 | `fx-series` — version 11's twelve stores repeated unchanged, plus one store keyed `[baseCurrency+quoteCurrency]` holding one row per currency pair: the pair, the raw daily `{timestamp, rate}` points and the instant the row was fetched; no secondary index and no upgrade, because nothing existing is rewritten and a cached date's rate is never rewritten (ADR-0107 §10); excluded from a backup and left in place by a restore like `prices` (ADR-0080), emptied by delete-all | #596 |
| 13 | `events` gains the `[sourceId+occurredAt+id]` index — version 12's thirteen stores repeated unchanged, the `events` store declaring that index beside `[occurredAt+id]`, `[type+occurredAt+id]` and `txid`; no upgrade runs and no stored row is rewritten, because the index is derived from stored rows | #604 |

A version is declared once. A rename, a key change or a transform of existing
rows is a different decision from adding a store: ADR-0019 puts it on an
`upgrade()` callback at the version that carries it, recorded by an ADR of its
own. Version 6 is both at once: it declares a version and adds no store —
version 5's seven stores are repeated unchanged — and its `upgrade()` rewrites one
field: every stored `wallet-spend` outflow takes the derived figure, whatever its
stored `pairingStatus`, `sats` is the only field written, and `updatedAt` is left
as stored. ADR-0040 decides the figure and ADR-0051 the transform's predicate.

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
   `apps/web/src/lib/db/client.test.ts` holds one for each version a database can
   be opened at (versions 1 to 12 today), plus one that upgrades a version-1
   database through version 3.
