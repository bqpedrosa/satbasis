# ADR-0057: A deletion removes the named rows, and a producer writes them back

- Status: Accepted
- Date: 2026-11-18
- Issues: #169 (this change, the ticket ADR-0023 D3 names); #421 (the follow-up
  that owns durable deletion)
- Supersedes: two sentences, each only as a statement about the log — ADR-0027
  `:256` "There is no delete path." and ADR-0036 `:281` "there is no delete path
  — so a pre-existing change receipt is not withdrawn". What each sentence
  explains about its producer stands: an ambiguous match still writes nothing and
  `observeUtxo` still clears no recorded spend (ADR-0027 `:143`, ADR-0036
  `:178`, `:314`). It also supersedes ADR-0023's three sentences that the
  refusal has no escape hatch, each only as a statement about the app's present
  behaviour: D3 `:128-130` "The refusal has no escape hatch today, because no
  per-entry deletion exists (R2) … until it lands, a user who wants to remove an
  account that owns entries cannot", §Consequences `:186-187` "refused until
  per-entry deletion exists. That gap is #169", and R11 `:209-210` "under D3 an
  account that owns entries cannot be removed, so the marker only describes
  legacy data". D3's rule stands — a zero count is what removes a source — and
  what changes is that Activity's delete and reassign are the hatch it named as
  absent. Nothing else in those records is reached and none of their bytes is
  edited.
- Reads: ADR-0023 (D2, D3, R1, R3, R8, R11 and §Rejected alternatives), ADR-0014
  (identity and local-owned fields), ADR-0027 (`:143`, `:256`), ADR-0036
  (`:178`, `:281`, `:314`), ADR-0033 (§"A broken pair is read as pending"),
  ADR-0037 (§"A group record that does not apply is read as not applying"),
  ADR-0038 and ADR-0039 (the wallet pass), ADR-0054 (the invalidation rule),
  ADR-0019 and `docs/design/schema-versions.md` (the version register), ADR-0020
  and ADR-0021 (the `.zksats` payload and restore), ADR-0016 and ADR-0004 (the
  port), `docs/design/field-lists/activity.md` and
  `docs/design/field-lists/sources.md`

## Context

ADR-0023 D3 made a `Source` an account and made removal refuse while any stored
event's `sourceId` names it. The refusal named the count and offered no confirm
action, and no screen could delete an entry, so an account that ever received data
could never be removed. ADR-0023 says "That gap is #169"; this is #169.

The producers that write those entries have no way to learn a row was withdrawn,
and two records reason from exactly that absence: ADR-0027 `:143` and `:256` say
an unconfirmed output and an ambiguous receipt cannot be corrected, and ADR-0036
`:178`, `:281` and `:314` say a recorded spend is monotone. A user-visible delete
is the path those clauses did not contemplate, and the maintainer's answer to the
question it raises (D1 in this run) is a **hard delete whose limit is written
down**: a re-import of the same statement, or a wallet rescan, writes the entry
back, and durable deletion is #421.

## Decision

### A delete is a delete

`LedgerRepository` gains `deleteEvents(ids)` beside `deleteGroups`. It removes the
named rows from the `events` store and writes nothing else: no counterpart, no
`transfer-groups` row, no `sources` row, no `strike-keys` row, no `utxos` row. The
Activity sheet's delete action acts on **the entry the sheet was opened for**, not
on the movement its row folds, and only after the confirmation is accepted.

### A reassignment writes one pair from one stored source

Moving an entry to another account resolves the target from the `sources` store at
write time and writes `sourceId` and `sourceLabel` from that one row in one
update. The event's `id`, `externalId` and pairing fields are not rewritten
(ADR-0014, ADR-0023 D2, ADR-0023 R1). A target that is not stored is refused and
writes nothing; a pair that already names the target writes nothing. Because the
label comes from the target row, no stored event names a source that is not
stored, and a `.zksats` export cannot carry a dangling reference this change
created (ADR-0020, ADR-0021). ADR-0023 R3 still leaves references that were
already dangling unrepaired.

### The limit, stated

No producer reads a record of a deletion, so the next run of the producer writes
the entry back:

- `mergeImportedEvents` finds no row for the id and pushes the incoming event
  (`packages/core/src/ledger/merge.ts:157-162`), so importing the same statement
  again re-creates a deleted imported entry under the account the import resolves.
- `decideOutput` takes its `stored === undefined` branch
  (`packages/core/src/chain-state/produce.ts:289-293`), so a wallet pass re-creates
  a deleted receipt with the wallet's `sourceId` and `sourceLabel`.
- `produceWalletSpendOutflows` writes when no stored row holds the computed id
  (`packages/core/src/chain-state/produce.ts:527-532`), so a deleted spend outflow
  is re-created by the next pass.

A re-import also leaves a reassigned pair as reassigned, because `sourceId` and
`sourceLabel` are local-owned and the merge does not touch them (ADR-0023 D2).
Durable deletion — a tombstone store, its Dexie version and its `.zksats` payload
member — is **#421**, filed with acceptance criteria, out-of-scope and a readiness
marker. The delete confirmation's copy therefore claims no permanence.

### What the clauses resting on "no delete path" now mean

Each clause holds as a statement about what the **producers and `observeUtxo`**
write, or about what the **refusal** does, and this change touches neither; what
is new is that a **person** can withdraw a row, or move it, and the next pass
writes it back:

- ADR-0027 `:143` — "the ledger has no delete path to fall back on" — still
  explains why an unconfirmed output writes nothing: the producer still cannot
  correct a written row. It no longer describes the ledger, because a person can
  delete one.
- ADR-0027 `:256` — "There is no delete path." — holds for the decision table it
  prefaces: an ambiguous match still writes nothing. It is superseded as a
  statement about the log, and #421 is where a tombstone makes it true again as
  one.
- ADR-0036 `:178` — "a spend event has no delete path" — still explains why
  `observeUtxo` never clears a recorded spend: the producer does not withdraw
  rows. A person can, and the next pass writes the outflow back.
- ADR-0036 `:281` — "there is no delete path" — still explains why a pre-existing
  change receipt is not withdrawn. It is superseded as a statement about the log:
  a person can now withdraw it, and the pass re-creates it; #421 is where a
  tombstone makes the clause true again as one.
- ADR-0036 `:314` — "a written spend event has no delete path" — still explains
  why a reorg that unspends an output is not a row clear, and that decision is
  unchanged.
- ADR-0023 D3 `:128-130` — "The refusal has no escape hatch today, because no
  per-entry deletion exists (R2) … until it lands, a user who wants to remove an
  account that owns entries cannot" — still explains why the dialog offers no
  confirm at a positive count: removal writes no event and the count is what
  decides it. It no longer describes the app, because Activity's delete and
  reassign are the hatch it named as absent; the gap it files as #169 is this
  change.
- ADR-0023 §Consequences `:186-187` — "removing one that does is refused until
  per-entry deletion exists. That gap is #169" — holds as ADR-0023's own rule,
  and the condition it names has landed: the refusal is now a state a person can
  leave rather than one they are held in.
- ADR-0023 R11 `:209-210` — "under D3 an account that owns entries cannot be
  removed, so the marker only describes legacy data" — loses only that premise:
  #166's removed-source marker acquires no new producer, and it can now also
  describe a source whose entries a person moved away or deleted.

No accepted record is edited: the clauses this record supersedes are named in its
`Supersedes:` line, and #421 is where a tombstone makes the two "no delete path"
sentences true again as statements about the log.

### What a deletion leaves the other rows reading as

The documents already decide it. ADR-0033's broken pair reads a transfer whose
counterpart is absent as pending, consuming nothing, realising nothing and listed
in `brokenPairEventIds`; ADR-0037's group record that does not apply throws
nothing, consumes nothing, and leaves its members on their own reading. The
survivor's stored `pairingStatus` and `pairedEventId` are not rewritten, so its
badge keeps what the event remembers and the sheet's existing **Unlink** clears
it. Deleting a group member leaves the `transfer-groups` row stored and the group
stops applying; the survivors fall to the broken-pair reading. A
`utxos.linkedEventId` may name a removed row, which nothing reads
(`findUtxosByLinkedEvent` has no caller in `apps/`), and the next wallet pass
rewrites it.

### A reassignment may target a wallet account, and here is what it leaves

A target is any stored `Source` other than the entry's own, a `wallet` one
included. Refusing wallets would leave every account of that kind unremovable,
because every entry a wallet owns is one its pass wrote — the rule ADR-0023 D3's
escape hatch exists for. `docs/design/field-lists/activity.md` §"Entry actions"
lists the targets and says what a moved row reads as; this section is why.

- **A `wallet-spend` outflow moved off its writer loses the writer's readings.**
  Its `id` and `externalId` still encode the wallet that produced it, so
  `isWalletSpendOutflow(event, event.sourceId)` recomputes both from the new pair,
  finds neither, and answers false
  (`packages/core/src/chain-state/wallet-spend.ts:137-156`): the sheet renders no
  residue line (`apps/web/src/app/(app)/activity/_lib/activity.ts:163-177`), and
  `spendFigureUpdates` skips it too, reading the same guard
  (`apps/web/src/lib/db/spend-figure-upgrade.ts:12-16`). Home's `underivedSpend`
  count is read from the stored `utxos` rows rather than from a `sourceId`
  (`deriveUnderivedSpends`, `packages/core/src/chain-state/wallet-spend.ts:96`),
  so it keeps counting a transaction whose entry no longer names the wallet.
- **A receipt moved between wallets keeps `utxos.linkedEventId`.** The receipt's
  id is `makeEventId(output)`, derived from the outpoint alone
  (`packages/core/src/chain-state/produce.ts:120-121`, `:290`), so no stored
  chain-state row has to be rewritten and none is written.
- **A producer pass writes its own writer's row and never reclaims a moved one.**
  The outflow's own writer computes the id it wrote and finds it stored, so it
  writes nothing (`produce.ts:527-532`); a spend row whose writer is no longer a
  stored source is skipped (`:439-448`, `:537-542`). A re-decidable receipt is
  found by `makeEventId`, derived from the outpoint alone, and its replacement
  carries the stored `sourceId` and `sourceLabel` (`makeCarriedBase`,
  `produce.ts:213-227`). A reassignment therefore survives a re-import and a
  rescan, the durability a deletion does not have.
- **A moved outflow is duplicated where a second stored wallet also spent its
  transaction.** The skip is the id computed for the wallet being scanned, so
  another stored `wallet` account whose outputs of that transaction are spent
  writes its own `<wallet>:<tx>` outflow beside the moved row — two wallet-scoped
  ids over one transaction (`packages/core/src/chain-state/spend.test.ts` "C8"),
  and the moved row's `id` does not collide because it still encodes the first
  writer. The spending transaction's own output is then a receipt candidate of
  two pending outflows, so the receipt pass writes no receipt for it
  (`produce.ts:376-378`): the movement reads as two pending outflows and no
  receipt, and a later pass writes the row its own writer computes, so nothing
  this change does clears it.

### No version and no format decision

The deletion writes the `events` store and nothing else, so no Dexie schema
version is declared and `docs/design/schema-versions.md` stays at version 6
(ADR-0019). A deleted row is simply absent from a `.zksats` export (ADR-0020,
ADR-0021); the sixth payload member a tombstone would need is #421's decision.

## Consequences

- **The store path is a port declared in core and implemented once.** `rg -n
  'deleteEvents' packages/core/src/ledger/repository.ts
  apps/web/src/lib/db/ledger-repository.ts` prints the declaration, the
  implementation and the object member;
  `rg -n 'deleteStoredLedgerEvent|reassignStoredLedgerEvent'
  apps/web/src/lib/db/ledger-mutations.ts` prints the two operations the hooks
  call, and no component or hook imports `dexie` (ADR-0016, ADR-0004, §5.1).
- **A delete removes only the named event and its counterpart stays as it was.**
  `apps/web/src/lib/db/ledger-mutations.test.ts` asserts the survivor's stored
  fields are unchanged and that `computeLots` lists it in `brokenPairEventIds`;
  it also asserts a deleted group member leaves the group row stored, that a
  deletion writes no `sources` or `strike-keys` row, and that the lots re-derive
  from the remaining log with no stored figure updated.
- **A reassignment writes both fields from one row and keeps identity.** The same
  file asserts the target's id and label, the unchanged `id`/`externalId`, a
  refusal for an unstored target, a no-op pair that writes nothing, that a later
  re-import leaves the pair as reassigned, that every stored event's `sourceId`
  resolves to a stored source, that an exported payload carries the same events
  and no dangling reference, and that restoring those bytes puts the rows back.
- **The limit is a stated property, not folklore.** A re-import writes a deleted
  imported event back (`apps/web/src/lib/db/csv-import.test.ts`), and a wallet
  pass re-creates a deleted receipt (`apps/web/src/lib/db/wallet-receipts.test.ts`)
  and a deleted spend outflow (`apps/web/src/lib/db/wallet-spends.test.ts`);
  these cases name the behaviour this record states, and #421 changes it.
- **A reassignment to a wallet account is a moved row, and the lines say what it
  reads as.** `rg -n 'isWalletSpendOutflow' apps/web/src/app` prints the residue
  line's guard, `rg -n 'isWalletSpendOutflow'
  apps/web/src/lib/db/spend-figure-upgrade.ts` prints the figure pass's skip, and
  `rg -n 'export const deriveUnderivedSpends'
  packages/core/src/chain-state/wallet-spend.ts` prints the count that reads the
  `utxos` rows instead. The guard is what those readers call, and cases hold the
  moved row's reading at each end:
  `packages/core/src/chain-state/wallet-spend.test.ts` "C16 — refuses another
  wallet's row" and "C16 — refuses a row whose id does not recompute";
  `apps/web/src/lib/db/spend-figure-upgrade.test.ts` "C16 — leaves another
  wallet's outflow alone" and "C16 — leaves a row whose id does not recompute
  alone" over the same two rows; and
  `apps/web/src/app/(app)/activity/_lib/activity.test.ts` "reads nothing for a
  wallet-spend id another wallet's writer wrote" for the residue line.
- **A landed write invalidates the ledger key and a refusal invalidates
  nothing.** `apps/web/src/hooks/use-delete-ledger-event.test.tsx` and
  `use-reassign-ledger-event.test.tsx` assert the `queryKey` on the landed write
  and its absence on a refusal (ADR-0054), and the store effect beside it.
- **A person can do it from Activity and the removal then succeeds.**
  `apps/web/playwright/activity.spec.ts` deletes an entry, reloads and finds it
  absent, removes the now-emptied account from Sources, and finds no row after
  another reload.
- **The screens' field lists and the glossary are current specification.**
  `docs/design/field-lists/activity.md` states both controls, their copy keys and
  what a reassignment to a `wallet` account leaves the row reading as; `home.md`
  names Activity's per-entry delete or reassign as the remedy that reaches the
  zero count removal then needs; `sources.md` §Remove-source confirm names both
  remedies and no longer says the app has no per-entry deletion; and
  `docs/design/glossary.md` defines a deletion and a reassignment and names the
  third writer of `sourceId`/`sourceLabel`.

## Non-goals

- **Durable deletion** — a tombstone store, its Dexie version and its `.zksats`
  member. #421, with its own criteria, out-of-scope and readiness marker.
- **Cascading deletion** of an account's events from the remove dialog. ADR-0023
  §Rejected alternatives refuses it; removal stays a storage operation.
- **Bulk rewrite or repair** of rows and references a store already carries
  (ADR-0023 R3).
- **Merging duplicate accounts or relabelling them** (ADR-0023 R6). A
  reassignment writes one entry's pair, never another entry's.
- **Account-scoped event identity** (ADR-0023 R1).
- **An undo, or a surface that lists deleted entries.** The hard delete is
  irreversible, and #421's out-of-scope names undo as a separate decision.
- **Restricting a reassignment target by kind, or rewriting the chain-state rows
  a move leaves.** A `wallet` account is a legal target — a person's escape hatch
  for an account whose every entry its pass wrote — and the stored `utxos` rows
  stay what the chain reported, as §"A reassignment may target a wallet
  account" states.
