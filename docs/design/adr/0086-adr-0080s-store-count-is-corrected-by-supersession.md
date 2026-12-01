# ADR-0086: ADR-0080's store count is corrected by supersession

- Status: Accepted
- Date: 2026-12-01
- Issues: #482
- Reads: `docs/design/adr/README.md` (the append-only rule), ADR-0080 (the record
  whose counting phrase this one supersedes), ADR-0084 (the `coverage` store
  master's #216 adds), ADR-0085 (the store this change adds), ADR-0072 (the
  shape: supersede a counting clause, never edit the record) and
  `apps/web/src/lib/db/replace.ts`
- Supersedes: two counting clauses of ADR-0080. Nothing in ADR-0080 is edited,
  and no rule it states moves.

  1. ADR-0080 §Decision A
     (`docs/design/adr/0080-adr-0021s-restore-clause-is-corrected-by-supersession.md:73-76`):

     > `replaceStores` opens its transaction over nine tables — `events`,
     > `deposits`, `sources`, `strike-keys`, `addresses`, `utxos`,
     > `transfer-groups`, `deleted-events` and `statements` — clears them, and
     > writes the payload into them

  2. ADR-0080 §Consequences (`:102-103`):

     > `sed -n '20,55p' apps/web/src/lib/db/replace.ts` lists the nine tables and
     > the writes

"nine tables" is displaced by eleven. ADR-0084 adds a `coverage` store at schema
version 10 and ADR-0085 a `reconciliations` store at schema version 11, and #482
adds the second to the same transaction the first is already in, so the swap
clears eleven tables and writes the payload into the seven it carries. Neither
store is a backup member, so no price row is touched by the additions and
ADR-0080's decision — a restore leaves the price store where it was — stands as
written.

## Consequences

- **The corrected count is printed from a fresh checkout.** `sed -n '20,56p'
  apps/web/src/lib/db/replace.ts` lists the eleven tables and the writes, and
  `apps/web/src/lib/db/replace.test.ts`'s "C19 — opens one read-write
  transaction over every store a restore replaces" holds it.
- **ADR-0080's decision is not restated and does not move.** The price store's
  absence from the swap (`rg -n 'prices' apps/web/src/lib/db/replace.ts` prints
  nothing), the freshness window and the delete-all clearer keep the evidence
  ADR-0080 names, including
  `apps/web/src/lib/backup/restore.test.ts`'s "takes no schema version and
  leaves the price store in place".
