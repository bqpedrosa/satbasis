# ADR-0026: Chain state is derived, disposable and excluded from the backup

- Status: Accepted
- Date: 2026-10-20
- Issues: #182, #179
- Supersedes: ADR-0019's consequence that schema version 4 is reserved for the
  price cache and owned by #101; ADR-0021's "one transaction over the four
  stores" sentence and the clause in its Consequences that the price cache's
  store "reserved at v4" is not part of a restore

## Context

#179's cold-wallet scan walks a wallet's derived addresses, asks the chain which
of them were used and which outputs are unspent, and needs what it learned to
outlive the tab so a later rescan is cheap and a receipt can be traced back to
the output that produced it. The ledger event log is the single source of truth
for holdings; the addresses and outputs are observations made while reading the
chain, and they are stored for the next read rather than because anything is
derived from them at rest.

Two questions follow. What the stored rows hold, given that ADR-0012's field
list declares `Address` and `Utxo` but neither a wallet on the UTXO row nor the
block time #179's receipt needs. And how the rest of the local data's rules — a
version is declared once and never released (ADR-0019), a restore replaces the
stores in one transaction (ADR-0021), a backup carries the ledger and not a
cache (ADR-0020), a disposable cache's failed write is not user-visible
(ADR-0024) — apply to a store that is new to all of them.

## Decision

### The stores and the version

`apps/web/src/lib/db/client.ts` declares schema version 4 with two stores beside
the four it already has, keyed per wallet:

| Store | Key | Indexes |
| --- | --- | --- |
| `addresses` | `${walletId}:${chain}:${index}` | `walletId`, `address` |
| `utxos` | `${walletId}:${txid}:${vout}` | `walletId`, `addressId`, `linkedEventId` |

Per wallet rather than per address or per outpoint, because nothing stops the
same descriptor being added twice under two labels: two sources then own the
same addresses and the same outputs, and it is the event identity
(`hash("wallet", "txid:vout")`, ADR-0014) that deduplicates across them, not the
store key. The `address` and `linkedEventId` indexes are therefore non-unique.
Unused derived addresses are stored too: the gap is measured in stored unused
addresses, so the rows are the record of how far the wallet was walked.

The key's value is composed by `makeAddressId` and `makeUtxoId` in
`packages/core`, and every component is also a field of the row. No consumer
recovers a component by splitting an id. Version 4 declares no `upgrade()`
callback: a new store needs none (ADR-0019), and the version-1, -2 and -3
declarations are untouched.

### Chain state is derived, never a balance source

Holdings, cost basis, portfolio value and the Activity screens are recomputed
from the ledger event log; nothing reads a balance from these stores. Chain
state records what the chain was last observed to say, so it can be thrown away
and rebuilt by rescanning the descriptor. The descriptor is what a backup
carries, and a restore rescans rather than remembering.

The `.zksats` payload is unchanged: five members (`events`, `deposits`,
`sources`, `strikeKeys`, `preferences`) and never an address or an outpoint,
excluded by construction in the same way ADR-0020 excludes the price cache.

### The stored row composes the domain shape

`ChainStateUtxo` is `Utxo` extended with `walletId` and `blockTime`, declared in
`packages/core` beside the port. ADR-0012's `Utxo` field list is the domain shape
for an output, and it is **not** superseded: `walletId` is the owning wallet's
record key rather than a property of the output, and `blockTime` is the chain
observation the store must carry. `Address` already declares `walletId`, so the
address row needs no wrapper.

### The block time is epoch milliseconds

`blockTime` is epoch milliseconds, the unit of every other time in the domain
(`occurredAt`, `createdAt`, `lastSyncedAt`). The one conversion from an upstream
`block_time` in Unix seconds happens in #184's relay adapter, where the value
first enters the app; #185 then sets a receipt's `occurredAt` to the stored
`blockTime` with no arithmetic.

`blockHeight` and `blockTime` are both `null` for an unconfirmed output, and `0`
is never a sentinel for either: it is a real block height and a real timestamp.

### A re-observation is merged, never a refusal

The stores are a record of observations, and a later scan may know less than an
earlier one. `observeAddress` keeps `used: stored.used || incoming.used`, so a
write carrying `false` never turns a stored `true` back; `observeUtxo` keeps
`linkedEventId: incoming.linkedEventId ?? stored.linkedEventId`, so a write
carrying `null` never erases a recorded link. Every other field is the incoming
observation. Refusing the batch instead would abort a whole scan over a stale
observation; because the port is the only writer, the rule has one
implementation.

Writes are validated before any row lands, inside the write transaction: an
address or output whose `id` is not the composed key of its own fields is
refused, and so is an output whose `addressId` names no stored address row or a
row of another wallet. A dangling `addressId` never reaches the store.

### The rows are reached through a port declared in core

`packages/core` declares `ChainStateRepository` in domain terms — wallet-scoped
write and read, the two index lookups, the per-wallet delete and the whole-store
clear — with no Dexie or IndexedDB type on it (ADR-0004, ADR-0016). The
implementation lives in `apps/web/src/lib/db`, the only module permitted to
import Dexie (CONTRIBUTING §5.1), and `listAddresses` orders numerically by
`(chain, index)` because the composed string key does not sort that way and the
gap walk needs ascending order.

The port is declared in `chain-state/index.ts` rather than a `repository.ts`, so
it sits in a module `packages/core/stryker.config.json` excludes from mutation: a
barrel declares no mutable logic, and `check:mutation-evidence` would otherwise
fail this change for a source with no report. That divergence from the layout
the sibling ports keep (`ledger/repository.ts`, `sources/repository.ts`) is
temporary and belongs to #197, which gives the evidence check a rule for a
type-only module; the port moves back beside `row.ts` when it lands.

Three methods — `findAddressesByAddress`, `findUtxosByLinkedEvent` and
`removeWalletChainState` — are declared with no production caller yet, the shape
ADR-0016's precedent argues against: it kept `LedgerRepository` to the methods a
caller used and deferred a cursor method until a cursor was defined. This port
decides differently, and the reason is that its callers are already specified
rather than hoped for — #184 reads by address, #185 by link, #166/#169 by wallet
— so the lookups land with the store they belong to instead of as three further
migrations of it. The cost is three tested-but-uncalled methods until those
tickets land; the benefit is one port shape rather than four.

The whole-store clear is registered with the other durable stores' clearers, so
"Delete all local data" empties chain state and the deletion survives a reload
(ADR-0024). Removing one wallet's chain state is keyed by that wallet alone, so
it cannot be asked to delete another wallet's rows; wiring removal to it is
#166/#169's accounting, not this store's.

### A restore clears chain state in the swap's transaction

ADR-0021 replaces local state in one transaction, and a file that omits a row
deletes it. A restored file carries no chain state, so leaving the stores alone
would let an older file roll the ledger back while a `linkedEventId` kept an
output marked as already recorded. `replaceStores` therefore opens its
transaction over the six stores and clears `addresses` and `utxos` before it
writes the payload. Clearing satisfies "no row for a wallet the restored sources
do not name, no link to an event the restored events do not contain" without a
reconciliation pass, and costs a rescan, which #179's story 21 expects. ADR-0021's
four-store sentence is superseded by this one; the `.zksats` payload and the
order of validation, export, swap and preferences are unchanged.

### A failed chain-state write is not a storage-write failure

ADR-0024 makes a failed write to user data surface where it happened, and
exempts a disposable cache whose loss costs only a refetch. Chain state is that
cache with a rescan as its recovery, so the repository lets an error propagate at
the seam and does not touch `StorageWriteError` or `noteStorageWrite`: a scan
cannot report a chain-state write through the path that reports a lost ledger or
exchange key. How a scan reports its own failure state is #184's.

### Version 4 is not the price cache's

ADR-0019's Consequences reserve the v4 row for the price cache and give it to
#101. That reservation is not honoured: #179 and #182 need the store now, and a
version is declared once rather than held. #101 takes the next free version when
it is unparked, and `docs/design/schema-versions.md` records version 4 as
declared by #182.

## Consequences

- A browser that has opened version 3 opens version 4 with its ledger, deposits,
  sources and stored exchange key intact, and both new stores empty. Every bump
  ships a migration test (ADR-0019), including this one.
- Chain state is cheap to lose: deleting it, clearing it through delete-all or
  losing it to a restore costs a rescan and never a ledger event.
- The address and outpoint indexes are deliberately non-unique, so a later scan
  must resolve a row by wallet as well as by address or link.
- A `null` `linkedEventId` is not indexed; such a row is reachable by primary key
  and by wallet, and a link appears in the `linkedEventId` index once one is
  recorded.
- The `.zksats` format, its five payload members and the restore ordering are
  unchanged; what changed is that a restore now also empties a store the file
  never carried.
- #101 inherits the next free version rather than version 4, and the register
  stops reserving a number.
