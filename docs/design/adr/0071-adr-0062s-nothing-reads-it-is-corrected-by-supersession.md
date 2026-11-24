# ADR-0071: ADR-0062's "nothing reads it" is corrected by supersession

- Status: Accepted
- Date: 2026-11-24
- Issues: #448
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0062 (the record whose
  reason clause this one supersedes), ADR-0063 (the narrower fact this record
  states for ADR-0062's sibling clause), `packages/core/src/chain-state/observe.ts`
  (the merge that reads the field) and
  `apps/web/src/lib/db/chain-state-repository.ts` (the port implementation and
  its one non-test caller)
- Supersedes: one reason clause of ADR-0062. Nothing in ADR-0062 is edited, and
  no rule it states moves.

  1. ADR-0062 §"What it does not cover"
     (`docs/design/adr/0062-a-deleted-entry-leaves-a-tombstone-the-producers-read.md:252-253`):

     > No `utxos.linkedEventId` naming a removed receipt is cleared, because
     > nothing reads it.

     "because nothing reads it" is displaced by §Decision's "No production path
     queries the field by event id, and the merge reads a stored value". The
     conclusion — nothing clears the link — stands, and the tombstone is what
     makes the conclusion true for a later wallet pass (ADR-0062 §Decision).

## Context

ADR-0063 stated this correction for ADR-0057's dangling-link sentence and
deliberately left ADR-0062's phrase alone: "this record does not read ADR-0062's
'because nothing reads it' (`:252-253`) as a claim about a merge that copies a
stored value forward"
(`docs/design/adr/0063-two-evidence-clauses-are-corrected-by-supersession.md`,
§Decision). A reader of ADR-0062 alone is still told the field is unread, which is
false in one production path, so the contract log's correction now reads the same
in both records.

What the tree shows at this change's base:

- `observeUtxo` carries a stored `linkedEventId` forward when an incoming row
  omits one — `packages/core/src/chain-state/observe.ts:25`, `linkedEventId:
  incoming.linkedEventId ?? stored.linkedEventId`.
- Two production paths reach it: the wallet scan at
  `apps/web/src/lib/chain/wallet-scan.ts:515`, `storedRow === undefined ? row :
  observeUtxo(storedRow, row)`, and the repository's own write at
  `apps/web/src/lib/db/chain-state-repository.ts:80`.
- `apps/web/src/lib/db/chain-state-repository.test.ts:279`, "keeps a recorded
  linkedEventId when the write carries null", holds the carry-forward.
- No production path queries the field by event id: `rg -n
  'findUtxosByLinkedEvent' apps packages` prints exactly ten lines and no
  production caller — the port member
  (`packages/core/src/chain-state/repository.ts:10`), the implementation and its
  re-export (`apps/web/src/lib/db/chain-state-repository.ts:105`, `:132`), the
  barrel (`apps/web/src/lib/db/index.ts:5`), and six lines of the
  implementation's own test file
  (`apps/web/src/lib/db/chain-state-repository.test.ts:17`, `:379`, `:390`,
  `:398`, `:408`, `:534`).

## Decision

### No production path queries the field by event id, and the merge reads a stored value

The field is read in one direction only. `observeUtxo` copies a recorded
`linkedEventId` forward when the incoming row omits one, which is a merge rule
about a stored value, not a lookup by event id. Nothing in `apps/` calls
`findUtxosByLinkedEvent` outside its own cases, so no surface, hook, route or
scan resolves a receipt from a `utxos` row.

ADR-0062's conclusion stands unchanged, and this record does not narrow it:
nothing clears a `linkedEventId` naming a removed receipt. The tombstone is what
makes that safe — a pass that carries the link forward writes no receipt for an id
a tombstone holds (ADR-0062 §"What a producer does with it, and what it does not"),
so the link is neither rewritten to another row nor cleared.

## Consequences

- **The superseded fragment is printed from a fresh checkout.** `sed -n
  '252,253p' docs/design/adr/0062-*.md` prints it, so a reader checks the
  quotation against the record's own bytes without opening a run.
- **The corrected claim is held by one case and one command.** "keeps a recorded
  linkedEventId when the write carries null"
  (`apps/web/src/lib/db/chain-state-repository.test.ts:279`) holds the merge that
  carries a recorded value forward, and `rg -n 'findUtxosByLinkedEvent' apps
  packages` prints the ten lines §Context enumerates — the port member, the
  implementation, its two re-export sites (`chain-state-repository.ts:132` and
  `index.ts:5`), and the test file's `:17`, `:379`, `:390`, `:398`, `:408` and
  `:534` — with no production caller among them.
- **No accepted record is edited.** `git log --oneline -1 --
  docs/design/adr/0062-a-deleted-entry-leaves-a-tombstone-the-producers-read.md`
  prints the commit that wrote ADR-0062, not this change's commit, and `git show
  --stat HEAD -- docs/design/adr/0062-*.md` names no file: this change adds a
  record and an index row and edits neither ADR-0062 nor any other accepted
  record.
- **The index row is where a reader following ADR-0062's clause lands.**
  `rg -n '0071' docs/design/adr/README.md` prints it, and it names
  `utxos.linkedEventId`, `observeUtxo` and `findUtxosByLinkedEvent`, which are
  the words the superseded clause is searched by.
- **A fresh checkout carries the commands above.** `bash
  scripts/factory-verify.sh` runs the project's gates over the tree this record
  lands in and prints one `PASS` line per gate it ran; it prints no
  `coverage-changed` line for this record, because a record judges no source.

## Non-goals

- **Editing ADR-0057, ADR-0062 or ADR-0063, or renumbering the index.** The log
  is append-only; the correction is this record.
- **Clearing a dangling link.** ADR-0062's clearing non-goal stands, and this
  record changes no code.
- **Finding a consumer for `findUtxosByLinkedEvent`.** The port member stays
  declared, implemented and tested; whether a surface should read it is not this
  change's question.
