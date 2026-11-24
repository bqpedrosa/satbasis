# ADR-0070: ADR-0057's deleted-entry limit is superseded by the tombstone

- Status: Accepted
- Date: 2026-11-24
- Issues: #448
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0057 (the record whose
  limit bullet this one supersedes), ADR-0062 (the tombstone that decides what
  the three producers write for a deleted id), ADR-0063 (the corrective shape
  this record copies) and `#421` (the ticket ADR-0062 answered)
- Supersedes: one bullet of ADR-0057 §Consequences. Nothing in ADR-0057 is
  edited, and no rule it states moves.

  1. ADR-0057 §Consequences
     (`docs/design/adr/0057-a-deletion-removes-the-named-rows-and-a-producer-writes-them-back.md:222-226`):

     > - **The limit is a stated property, not folklore.** A re-import writes a
     >   deleted imported event back
     >   (`apps/web/src/lib/db/csv-import.test.ts`), and a wallet pass re-creates
     >   a deleted receipt (`apps/web/src/lib/db/wallet-receipts.test.ts`) and a
     >   deleted spend outflow (`apps/web/src/lib/db/wallet-spends.test.ts`);
     >   these cases name the behaviour this record states, and #421 changes it.

     "A re-import writes a deleted imported event back … and a wallet pass
     re-creates a deleted receipt and a deleted spend outflow … and #421 changes
     it" is displaced by §Decision's "The three producers write nothing for an id
     a tombstone holds". #421 landed as ADR-0062, so the change the sentence
     promises has happened, and the sentence still tells a reader of ADR-0057
     alone that the producers write a deleted entry back.

## Context

ADR-0057 was the record for `#169`'s per-entry deletion: the `events` row goes and
nothing durable remembers that it did. Its §Consequences stated that limit
honestly and named the cases that held it — a re-import re-creating an imported
event, a wallet receipt pass re-creating a receipt, and a wallet outflow pass
re-creating a spend — and handed the fix to `#421`.

`#421` closed as the change that landed ADR-0062: a `deleted-events` store keyed
by the removed id, carried in the encrypted payload, read by the three producers.
The same three test files now hold the opposite behaviour:

- `apps/web/src/lib/db/csv-import.test.ts:640` — "C4 — writes no event for an id a
  tombstone holds and counts that row as skipped", and `:667` — "C5 — a Coinbase
  row whose id a tombstone holds is skipped the same way".
- `apps/web/src/lib/db/wallet-receipts.test.ts:989` — "C6 — writes no receipt whose
  id a tombstone holds when the wallet pass runs again".
- `apps/web/src/lib/db/wallet-spends.test.ts:186` — "C7 — writes no outflow whose
  id a tombstone holds when the wallet pass runs again".

So the limit is no longer a property of the tree, and ADR-0057's own non-goal
("Durable deletion", handed to `#421`) was superseded by ADR-0062. The one
sentence that still reads as though the producers write a deleted entry back is
this bullet, which ADR-0063 left alone because no finding named it
(`docs/design/adr/0063-two-evidence-clauses-are-corrected-by-supersession.md`,
§Non-goals). The log is append-only, so the correction is a record that quotes the
bullet rather than an edit of ADR-0057.

## Decision

### The three producers write nothing for an id a tombstone holds

A deletion writes a `{ id, deletedAt }` row into `deleted-events` (ADR-0062), and
each producer reads it before writing:

- The statement merge skips an incoming event whose id a tombstone holds and
  counts the row as `skipped`, which
  `apps/web/src/lib/db/csv-import.test.ts:640` holds for Strike and `:667` for
  Coinbase.
- The wallet receipt pass hands the tombstoned ids to the core producer as
  `deletedEventIds`, so an output whose receipt id a tombstone holds writes no
  receipt, which `apps/web/src/lib/db/wallet-receipts.test.ts:989` holds.
- The wallet outflow pass does the same for a computed outflow id, which
  `apps/web/src/lib/db/wallet-spends.test.ts:186` holds.

What still happens, so this record claims no more than the tree does: a deletion
recorded before Dexie version 7 has no tombstone and can still be written back —
ADR-0062 says so, and that limit is unchanged. A re-import or a rescan of a
*reassigned* row is a different case and ADR-0057's neighbouring bullet ("A
reassignment writes both fields from one row and keeps identity") stands.

## Consequences

- **The superseded bullet is printed from a fresh checkout.** `sed -n '222,226p'
  docs/design/adr/0057-*.md` prints it, so a reader checks the quotation against
  the record's own bytes without opening a run.
- **The corrected claim is held by three cases.**
  `apps/web/src/lib/db/csv-import.test.ts:640` and `:667`,
  `apps/web/src/lib/db/wallet-receipts.test.ts:989` and
  `apps/web/src/lib/db/wallet-spends.test.ts:186` assert that no row is written
  for an id a tombstone holds, one case per producer.
  `pnpm test:unit` runs all three.
- **No accepted record is edited.** `git log --oneline -1 --
  docs/design/adr/0057-a-deletion-removes-the-named-rows-and-a-producer-writes-them-back.md`
  prints the commit that wrote ADR-0057, not this change's commit, and `git show
  --stat HEAD -- docs/design/adr/0057-*.md` names no file: this change adds a
  record and an index row and edits neither ADR-0057 nor any other accepted
  record.
- **The index row is where a reader following ADR-0057's limit lands.**
  `rg -n '0070' docs/design/adr/README.md` prints it, and it names `#421`, the
  `deleted-events` tombstone and the three producers, which are the words the
  superseded bullet is searched by.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh` runs the project's gates over the tree this record
  lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Editing ADR-0057 or ADR-0062, or renumbering the index.** The log is
  append-only; the correction is this record.
- **Backfilling a tombstone for a deletion recorded before version 7.** ADR-0062
  declares it a non-goal, and this record restates no part of that decision.
- **ADR-0057's dangling-link sentence.** ADR-0063 corrected it, and this record
  does not reach it.
