# ADR-0080: ADR-0021's restore clause is corrected by supersession

- Status: Accepted
- Date: 2026-11-29
- Issues: #465
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0021 (the record whose
  consequence this one supersedes), ADR-0026 (the record whose `Supersedes:` line
  names the same clause and decides nothing about this store), ADR-0020 (the
  payload that carries no price member), `docs/design/glossary.md` §Price cache
  (the current specification), `docs/design/schema-versions.md` (the versions
  that declare the two stores), `apps/web/src/lib/db/replace.ts` (the swap that
  leaves the store) and `apps/web/src/lib/db/price-repository.ts` with
  `apps/web/src/hooks/use-price-series.ts` (the freshness a stored row is served
  under)
- Supersedes: one consequence clause of ADR-0021. Nothing in ADR-0021 or ADR-0026
  is edited, and no rule either states moves.

  1. ADR-0021 §Consequences
     (`docs/design/adr/0021-restore-replaces-local-state.md:111-113`):

     > The price cache is not part of a restore: the file excludes it and its
     > store, reserved at v4, is neither read nor written, so a restored browser
     > refetches prices rather than carrying them across.

     "so a restored browser refetches prices rather than carrying them across" is
     displaced by §Decision's "A restore leaves the price store where it was".
     The clause's other two statements stand — the file excludes the price cache,
     and the swap neither reads nor writes its rows — and the "reserved at v4"
     phrase was already displaced by ADR-0026, which took version 4 for chain
     state. A store the swap neither reads nor writes is left in place, which is
     the half the displaced sentence got backwards: the rows are carried across,
     not thrown away.

## Context

ADR-0021 was written on 2026-10-18, before a price store existed. Its "No schema
version is taken" section says the cache "is neither read nor written"
(`docs/design/adr/0021-restore-replaces-local-state.md:97-101`), and its
Consequences draw a conclusion from that: a restored browser refetches prices
rather than carrying them across.

Two things have changed since. ADR-0026 took version 4 for `addresses` and
`utxos` (`docs/design/schema-versions.md:18`), so the "reserved at v4"
reservation never held, and a price store was declared later at version 9
(`docs/design/schema-versions.md:23`), so the clause now describes a store the
record never saw.

ADR-0026 already names the sentence. Its `Supersedes:` line
(`docs/design/adr/0026-chain-state-is-derived.md:6-9`) carries "the clause in its
Consequences that the price cache's store 'reserved at v4' is not part of a
restore". That supersession reaches the reservation the phrase asserts: what
ADR-0026 decides about a restore is that `replaceStores` clears the two chain
stores it had just declared, in its own "A restore clears chain state in the
swap's transaction", and it was written before any `prices` store existed — a
record cannot decide what a restore does to a store declared nine versions
later. The clause ADR-0026 names stays in ADR-0021's bytes, and the consequence
drawn from it, the refetch, is neither the reservation nor the chain-store clear.

The tree contradicts the consequence. `replaceStores` is the one swap a restore
performs, and it does not touch `db.prices`; the price store's rows are the rows
a restore finds. `docs/design/glossary.md` §Price cache already states the
behaviour — "excluded from a backup, emptied by delete-all, and left in place by
a restore" (`docs/design/glossary.md:333-336`) — so the record is what lags.

The log is append-only (`docs/design/adr/README.md`), so the correction is a new
record that quotes the clause it displaces, in ADR-0069's shape.

## Decision

### A restore leaves the price store where it was

`replaceStores` opens its transaction over nine tables — `events`, `deposits`,
`sources`, `strike-keys`, `addresses`, `utxos`, `transfer-groups`,
`deleted-events` and `statements` — clears them, and writes the payload into them
(`apps/web/src/lib/db/replace.ts:20-55`). `db.prices` is not in that list and the
function names it nowhere, so the store is neither cleared nor written: the rows
a restore finds are the rows it leaves.

The payload carries no price member by construction (ADR-0020), so a restore
neither imports a price row nor removes one. A browser restored inside
`PRICE_CACHE_STALE_MS` of a fetch therefore serves the pre-restore row rather
than refetching: `isPriceCacheFresh` holds while `now - fetchedAt` is below the
60 000 ms ceiling (`apps/web/src/lib/db/price-repository.ts:5-11`), and
`usePriceSeries` returns a stored fresh row before it asks the relay
(`apps/web/src/hooks/use-price-series.ts:14-16`). Once the row is stale the next
read fetches, which is the behaviour the superseded sentence claimed for every
restore.

The store's own clear is delete-all's, not the swap's: `clearPriceSeries`
(`apps/web/src/lib/db/price-repository.ts:23-25`) is registered as the `prices`
clearer (`apps/web/src/components/local-store-provider.tsx:68-71`), which is what
`docs/design/glossary.md` §Price cache means by "emptied by delete-all, and left
in place by a restore".

## Consequences

- **The superseded words are printed from a fresh checkout.** `sed -n '111,113p'
  docs/design/adr/0021-*.md` prints the quoted clause, so a reader checks the
  quotation against the record's own bytes without opening a run.
- **The corrected claim is held by the swap, the payload and three tests.**
  `sed -n '20,55p' apps/web/src/lib/db/replace.ts` lists the nine tables and the
  writes, and `rg -n 'prices' apps/web/src/lib/db/replace.ts` prints nothing.
  `apps/web/src/lib/db/replace.test.ts:193` is "C16 — leaves the price cache in
  place when a restore replaces the stores";
  `apps/web/src/lib/backup/restore.test.ts:1010` is "takes no schema version and
  leaves the price store in place", whose body at `:1022-1028` puts a row in
  `db.prices`, restores, and asserts the row is unchanged while
  `Object.hasOwn(payload, "prices")` is false.
- **The version each store occupies is in the register.** `sed -n '18p;23p'
  docs/design/schema-versions.md` prints version 4 as `addresses`/`utxos` and
  version 9 as `prices`, which is why ADR-0026's reservation phrase and this
  clause are two claims rather than one.
- **A stored row is served for sixty seconds, not refetched.** `sed -n '5,11p'
  apps/web/src/lib/db/price-repository.ts` prints the ceiling and the predicate,
  `sed -n '14,16p' apps/web/src/hooks/use-price-series.ts` prints the early
  return, and `apps/web/src/lib/db/price-repository.test.ts:130-145` holds the
  boundary on both sides of `PRICE_CACHE_STALE_MS`.
- **No accepted record is edited.** `git log --oneline -1 --
  docs/design/adr/0021-restore-replaces-local-state.md
  docs/design/adr/0026-chain-state-is-derived.md` prints each record's own author
  commit, not this change's, and `git show --stat HEAD` names this change's added
  records and their index rows: this change adds a record and edits neither
  ADR-0021 nor ADR-0026.
- **The index row is where a reader following ADR-0021's clause lands.**
  `rg -n '0080' docs/design/adr/README.md` prints it, and it names `prices`,
  `replace.ts` and `PRICE_CACHE_STALE_MS`, which are the words the superseded
  clause is searched by.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh` runs the project's gates over the tree this record
  lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Editing ADR-0021 or ADR-0026, or renumbering the index.** The log is
  append-only; the correction is this record.
- **Emptying the price cache on restore.** The swap leaves the store and
  `docs/design/glossary.md` §Price cache says so; a restore that cleared it would
  be a decision about the store, not a correction of this sentence.
- **Restating what the payload carries.** ADR-0020 decides the format and its
  members; this record reads its exclusion of the price cache and restates none
  of it.
