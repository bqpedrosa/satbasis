# ADR-0104: ADR-0100's mutation-seam bullet is corrected by supersession

- Status: Accepted
- Date: 2026-12-11
- Issues: #566
- Reads: `docs/design/adr/README.md` (the append-only rule), ADR-0100 (the
  bullet this record corrects), ADR-0103 (the delete-all clause it alone
  supersedes), ADR-0095 and ADR-0096 (the shape a correction record takes),
  `apps/web/src/lib/db/ledger-mutations.test.ts`
- Supersedes: the placement of one clause in ADR-0100 §Consequences' second
  bullet, "The restore and its refusal are held at the mutation seam"
  (`docs/design/adr/0100-a-deleted-ledger-entry-can-be-undone-in-the-same-session.md:141-154`).
  Nothing in ADR-0100 is edited, and no decision it states moves.

  1. ADR-0100 §Consequences, the mutation-seam bullet, at `:146-152`:

     > "undo leaves the survivor, the group and the utxo row as the deletion
     > left them" (the survivor byte-unchanged and no longer a broken pair,
     > the group row stored and still not applying), "undo rejoins a group
     > with its member back so the group applies again" (that member deleted,
     > the group resolving to nothing, and applying again once the row is
     > back), the utxo's `linkedEventId` still naming the restored row),
     > "undo refuses an entry whose source is gone" (nothing restored, the
     > tombstone standing)

     The clause "the utxo's `linkedEventId` still naming the restored row"
     and the closing paren after it, stranded there after the rejoins case,
     are displaced by §Decision: the clause sits inside the survivor case's
     parenthetical, and the rejoins case closes on the group applying again.
     Every other case the bullet cites, and every clause in it, stands.

## Context

ADR-0100 §Consequences names the evidence for its restore decision case by
case, and its mutation-seam bullet tangles two of them. The survivor case
closes at "the group row stored and still not applying", the rejoins case
follows and closes at "applying again once the row is back", and only then
does the bullet add "the utxo's `linkedEventId` still naming the restored
row" with a paren that closes nothing the rejoins case opened. Read in
order, the clause attaches to the rejoins case — the one case in the bullet
that asserts nothing about a utxo row.

The tests the bullet cites decide where the clause belongs.
`apps/web/src/lib/db/ledger-mutations.test.ts:395`'s survivor case, "undo
leaves the survivor, the group and the utxo row as the deletion left them",
seeds a utxo row naming the deleted entry and asserts it unchanged across
the undo (`listUtxos` equal to the seeded row at `:414` after the deletion
and at `:429` after the restore). The rejoins case at `:435`, "undo rejoins
a group with its member back so the group applies again", asserts the group
resolving to nothing while the member is gone and applying again once the
row is back, and asserts nothing about a utxo row. The clause therefore
belongs to the survivor case's parenthetical and nowhere else — which is
also what the case's own title, naming the utxo row among the three rows
left as the deletion left them, already says.

The log is append-only (`docs/design/adr/README.md:3-5`): an accepted
record is not edited, and a later decision supersedes it with a new record
that names it, the renumbering reconciliation at `:19-27` being the one
stated in-place exception. So the correction is this record, quoting the
tangled run and stating the clause's correct home, in the shape of
ADR-0095 and ADR-0096 — not a move of the clause inside ADR-0100's bytes.

## Decision

### The clause sits inside the survivor case

ADR-0100 §Consequences' mutation-seam bullet is read this way: the survivor
case's parenthetical runs "the survivor byte-unchanged and no longer a
broken pair, the group row stored and still not applying, and the utxo's
`linkedEventId` still naming the restored row", closing its own paren
there. The clause states what the survivor case at
`ledger-mutations.test.ts:395` asserts at `:414` and `:429` — the stored
utxo row equal before and after the undo — and the case's title names the
utxo row as one of the three the deletion left and the undo leaves.

### The rejoins case closes on the group applying again

The rejoins case's parenthetical ends at "applying again once the row is
back", with no stranded clause and no stray closing paren after it. That
is the whole of what the case at `ledger-mutations.test.ts:435` asserts:
the group resolving to nothing while its member is deleted, and applying
again, member included, once the captured row is restored.

### Nothing else in ADR-0100 moves

The correction is to the placement of one clause in one evidence bullet.
ADR-0100's Decision stands entire — the exact captured row held in memory
only, the one-transaction restore removing its tombstone, the source-gone
refusal with a `sourceId` of `null` restoring, and neither the survivor's
pairing fields, the `transfer-groups` row nor any `utxos.linkedEventId`
rewritten — as does every other case the bullet cites ("undo puts the row
back and leaves no tombstone" at `:366`, "undo refuses an entry whose
source is gone" at `:462`, the `sourceId: null` restore at `:478`, and "a
producer pass after undo writes nothing for the restored id" at `:494`).
ADR-0103's supersession of the delete-all clause is untouched, and no
clause's meaning changes: only where this clause sits, and which case it
closes.

## Consequences

- **The tangled bullet is printed from a fresh checkout.** `sed -n
  '141,154p'
  docs/design/adr/0100-a-deleted-ledger-entry-can-be-undone-in-the-same-session.md`
  prints the mutation-seam bullet with the clause stranded after the
  rejoins case and its stray paren, beside this record's corrected reading.
- **The two cases are printed beside it.** `sed -n '395p;414p;429p;435p'
  apps/web/src/lib/db/ledger-mutations.test.ts` prints the survivor case's
  title and the two `listUtxos` assertions that hold the clause, and the
  rejoins case's title, which asserts nothing about a utxo row.
- **No accepted record is edited.** `git log --oneline -1 --
  docs/design/adr/0100-a-deleted-ledger-entry-can-be-undone-in-the-same-session.md`
  prints ADR-0100's own author commit, one path at a time, and this change
  edits none of ADR-0100, ADR-0103 or any other accepted record:
  `docs/design/adr/README.md` gains this record's index row and ADR-0100's
  missing one, and the log's summary rows are not accepted records' bytes.
- **The index carries both rows a reader lands on.** `rg -n '0100|0104'
  docs/design/adr/README.md` prints ADR-0100's row between `0099` and
  `0101` and this record's row after `0103`, each summarising only what its
  record decides.

## Non-goals

- **Editing ADR-0100's bytes to move the clause in place.** The log is
  append-only; the correction is this record and its own index row.
- **Re-opening ADR-0100's Decision or ADR-0103's supersession.** Both stand
  as written; this record moves only where the `linkedEventId` clause sits.
- **Adding a check that the index lists every record.** No such check
  exists beside the index today; ADR-0100's missing row is restored by
  this change's index row, and a mechanical completeness gate is a separate
  decision.
