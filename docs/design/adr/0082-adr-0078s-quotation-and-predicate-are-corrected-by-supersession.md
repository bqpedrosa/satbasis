# ADR-0082: ADR-0078's quotation, its §2 closing paragraph and its predicate are corrected by supersession

- Status: Accepted
- Date: 2026-11-29
- Issues: #465
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0078 (the record these
  three clauses belong to), `apps/web/messages/en.json` (the catalogue the
  quotation is read from), `apps/web/src/app/(app)/sources/_lib/sources.ts` (the
  predicate the record names) and `apps/web/src/lib/chain/wallet-scan.ts` (both
  causes of an `inconclusive` chain)
- Supersedes: three clauses of ADR-0078. Nothing in ADR-0078 is edited, and no
  rule it states moves.

  1. ADR-0078 §7
     (`docs/design/adr/0078-a-refused-address-leaves-the-walks-rows-committed.md:154-157`):

     > A wallet row that is `active` with a `lastError` renders
     > `Sources.wallet.lastErrorPartial` — "Some addresses could not be read (…) ·
     > these totals are a lower bound" — and every other row keeps
     > `Sources.lastError`.

     The quotation is displaced by §Decision's "The quotation is the catalogue's
     current sentence". The rest of the sentence — the `active` + `lastError` row
     renders the partial copy, and every other row keeps `Sources.lastError` —
     stands.

  2. ADR-0078 §2's closing paragraph
     (`docs/design/adr/0078-a-refused-address-leaves-the-walks-rows-committed.md:103-106`):

     > The claim the copy makes is the one the walk
     > supports: an address could not be read, so addresses beyond it were not walked —
     > never that funds sit beyond the derived range, which only the two limit states
     > say.

     "an address could not be read, so addresses beyond it were not walked" is
     displaced by §Decision's "Both causes stop the walk at the same claim". The
     paragraph's second half — that neither cause claims funds sit beyond the
     derived range, which only the two limit states say — stands.

  3. The predicate name at ADR-0078 `:25`, `:159` and `:200`:

     > `apps/web/src/app/(app)/sources/_lib/sources.ts`
     > (`hasNoUsedAddresses`)

     and, in §7, "`hasNoUsedAddresses` requires both chains to read `complete`",
     and, in §Consequences, "`apps/web/src/app/(app)/sources/_lib/sources.test.ts`
     holds `hasNoUsedAddresses`".

     `hasNoUsedAddresses` is displaced by §Decision's "The predicate is
     `provesNoUsedAddresses`"; the tree exports no name but that one.

## Context

Three clauses of ADR-0078 describe surfaces the change that wrote them had just
moved, and each names something the tree no longer holds.

§7 quotes `Sources.wallet.lastErrorPartial`. The catalogue's sentence
(`apps/web/messages/en.json:371`) is "Some addresses could not be read, or the
scan's rows could not be saved on this device ({message}) · the scan kept what it
recorded, so these totals are a lower bound." The quotation's ellipsis elides
the second cause, which the record's own §2 already states at `:82-90`: a refused
address and a chain whose rows could not be saved both leave a chain
`inconclusive`.

§2's closing paragraph states the claim as the address alone — "an address could
not be read, so addresses beyond it were not walked" — which is half of what §2
has just said. `apps/web/src/lib/chain/wallet-scan.ts` names both:
`stoppedChainWalk` (`:169`) is the empty stopped walk a chain's failed write
leaves in its place, and `CHAIN_STATE_WRITE_FAILED` is the code the run takes for
it (`:510-511`, `:630`).

The predicate is exported as `provesNoUsedAddresses`
(`apps/web/src/app/(app)/sources/_lib/sources.ts:60-65`). `rg -n
'hasNoUsedAddresses' apps packages` prints nothing, and the rename is not
cosmetic: the function proves emptiness — a `complete` scan with no used address
on either chain — rather than counting used addresses.

The log is append-only (`docs/design/adr/README.md`), so each correction is a
record that quotes the clause, in ADR-0069's shape.

## Decision

### The quotation is the catalogue's current sentence

`Sources.wallet.lastErrorPartial` reads: "Some addresses could not be read, or the
scan's rows could not be saved on this device ({message}) · the scan kept what it
recorded, so these totals are a lower bound."
(`apps/web/messages/en.json:371`). A reader wanting the copy opens that path; the
record states the sentence once with the path beside it rather than transcribing
it a second time.

### Both causes stop the walk at the same claim

A chain reads `inconclusive` for either reason: an address the relay could not
answer, or a chain whose observed rows could not be saved
(`docs/design/adr/0078-a-refused-address-leaves-the-walks-rows-committed.md:82-90`).
In both, the walk stopped before it proved the gap, so some addresses were never
asked. The claim the copy makes is the one both support: an address could not be
read, or the chain's rows could not be saved, so the walk stopped short of
proving the gap — never that funds sit beyond the derived range, which only the
two limit states say. §2's closing paragraph states that pair, and §7's quotation
is the catalogue's sentence, which carries both.

### The predicate is `provesNoUsedAddresses`

The export is `provesNoUsedAddresses`
(`apps/web/src/app/(app)/sources/_lib/sources.ts:60`): it answers `true` only
when the scan is `complete`, neither chain reports a used address, and both
chains read `complete`. Every site ADR-0078 names it at — its `Reads:` line
(`:25`), §7 (`:159`) and its §Consequences evidence bullet (`:200`) — reads that
name, and `apps/web/src/app/(app)/sources/_lib/sources.test.ts` describes the
function under `provesNoUsedAddresses` (`:50-120`).

## Consequences

- **The superseded words are printed from a fresh checkout.** `sed -n
  '25p;103,106p;154,157p;159p;200p'
  docs/design/adr/0078-a-refused-address-leaves-the-walks-rows-committed.md`
  prints every quoted clause, so a reader checks the quotations against the
  record's own bytes without opening a run.
- **The corrected copy is the catalogue's.** `sed -n '371p'
  apps/web/messages/en.json` prints the sentence, and `rg -n 'lastErrorPartial'
  apps/web/messages/en.json apps/web/src` prints the key and the one place it is
  rendered.
- **Both causes are named by the scan.** `sed -n '160,175p;505,515p'
  apps/web/src/lib/chain/wallet-scan.ts` prints `stoppedChainWalk` and its use
  beside `CHAIN_STATE_WRITE_FAILED`, and `apps/web/src/lib/wallet-scan-run.test.ts:478`
  is "records active with a refused address and a stamped time", which holds the
  `active` + `lastError` stamp over a chain that reads `inconclusive`.
- **The predicate is the exported name.** `sed -n '60,65p'
  'apps/web/src/app/(app)/sources/_lib/sources.ts'` prints it,
  `rg -n 'provesNoUsedAddresses' apps packages` prints the export and its
  callers, and `rg -n 'hasNoUsedAddresses' apps packages` prints nothing.
- **No accepted record is edited.** `git log --oneline -1 --
  docs/design/adr/0078-a-refused-address-leaves-the-walks-rows-committed.md`
  prints the commit that wrote ADR-0078, not this change's, and `git show --stat
  HEAD` names this change's added records and their index rows: this change adds a
  record and edits no accepted record, ADR-0078 included.
- **The index row is where a reader following ADR-0078's clause lands.**
  `rg -n '0082' docs/design/adr/README.md` prints it, and it names
  `lastErrorPartial`, `provesNoUsedAddresses` and both causes, which are the words
  the superseded clauses are searched by.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh` runs the project's gates over the tree this record
  lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Editing ADR-0078, or renumbering the index.** The log is append-only; the
  correction is this record.
- **Renaming the predicate in the tree, or restoring `hasNoUsedAddresses`.** The
  export is `provesNoUsedAddresses`; this record corrects where the record sends a
  reader, not the name the code carries.
- **Restating §2's rule.** The record's §2 stands, and only its closing
  paragraph's single cause moves.
