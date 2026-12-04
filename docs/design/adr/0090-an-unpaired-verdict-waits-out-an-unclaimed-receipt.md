# ADR-0090: An unpaired verdict waits out an unclaimed receipt

- Status: Accepted
- Date: 2026-12-03
- Issues: #280
- Reads: ADR-0042 (the completed search, its subject, its accounting-set gate,
  its candidate set, its write and its idempotence), ADR-0037 (a movement is n
  outflows and m inflows, and a group member reads `paired` with a null link),
  ADR-0053 (`unpaired` is final and the accounting reads it as a disposal),
  ADR-0050 (the group reports its residual, and one transaction's fee is read
  once), ADR-0089 (a person's claim is recorded as `dismissed`), ADR-0007 (the
  three pairing states and their meanings), ADR-0027 (`windowMs` and
  `toleranceSats` are the caller's parameters and hold no core default),
  `docs/design/field-lists/activity.md` (the group candidates, and the
  `unpaired` evidence) and `docs/design/glossary.md` (**Utxo**, **Pairing
  status**)
- Supersedes: ADR-0042 §"The candidate set"'s opening clause
  (`docs/design/adr/0042-a-completed-search-marks-an-outflow-unpaired.md:164`),
  the clause at `:164`:

  > Any candidate leaves the outflow `pending`; only their absence decides.

  and the two clauses that read `pending` as "no search completed": ADR-0042's
  §Consequences bullet at `:229-231`

  > `pending` still means no search completed, and that distinction is the one
  > #32 reads.

  and ADR-0007's §Decision at `:27`

  > - `pending`: no counterparty search has completed; the event is provisional.

  All three are displaced by §Decision 1: a candidate's absence inside the pair
  window no longer decides while an unclaimed receipt sits inside the withhold
  band, so the outflow stays `pending` for a second reason — a completed search
  that found no candidate but not no receipt. The pass's subject
  (`isPendingOutflow`), its accounting-set gate, its candidate rule, its write
  (`{ ...outflow, pairingStatus: "unpaired", updatedAt: now }`), its sort and
  its idempotence all stand, and ADR-0042 is not edited. Its §Consequences
  bullet "A batched movement is not decided" hands this shape to #280 and is
  answered rather than altered: the withhold is the deciding rule that bullet
  leaves to this record.

## Context

ADR-0042's completed search writes `pairingStatus: "unpaired"` on a `pending`
`selfTransferOut` once every source other than the outflow's own accounts for
the window and no candidate exists. A candidate is one confirmed wallet output
or another source's `selfTransferIn` inside `windowMs` and within
`toleranceSats`, and ADR-0053 makes the verdict final: a later row does not
re-decide it, and the lot walk consumes the outflow's lot as a disposal.

A movement whose receipt arrives as fewer, larger outputs has no such
candidate. Six 100 000-sat sends consolidated into two 300 000-sat outputs are
ADR-0037's group — six outflows and two inflows asserted as one movement — and
none of the six outflows is within the pair tolerance of either output. Once
each outflow's own source passes the bound, ADR-0042 writes five of them
`unpaired`, `docs/design/field-lists/activity.md` stops offering them as group
candidates, and the accounting reads each as a disposal to a third party. A
person can no longer record the movement the chain plainly shows.

The receipt that would resolve the movement is stored and unclaimed: a
confirmed wallet output becomes a re-decidable `unknownBasisAcquisition`, and a
Strike-imported arrival becomes a `pending` `selfTransferIn`. Neither is a pair
candidate at the movement's amounts, and both are group candidates the panel
offers. The verdict is therefore written while a receipt the panel could still
group is sitting in the log.

## Decision

`produceUnpairedOutflowDecisions` gains one guard after the accounting-set gate
and the candidate test. An outflow is left `pending` while

`[outflow.occurredAt, outflow.occurredAt + withholdWindowMs]`

holds at least one **unclaimed receipt**.

1. **The withhold window is forward-only and inclusive at both ends.** The pair
   window is symmetric (`|candidate.occurredAt − outflow.occurredAt| <=
   windowMs`); the withhold window starts at the outflow's own instant and ends
   at `occurredAt + withholdWindowMs`, both ends included. A receipt after the
   outflow is what a movement's arrival looks like, and a shift earlier than
   the outflow has already been available to the pair rule for the whole
   symmetric window. No amount predicate applies: the group panel sums its
   members and reports the residual (ADR-0050), so the amount is the one thing
   a batched movement is allowed to have wrong. No source predicate applies
   either, so a receipt at the outflow's own source withholds exactly as one at
   a peer source does.
2. **The withhold set is the receipts a group can claim.** It is a
   `selfTransferIn` whose own `pairingStatus` is `pending` and whose
   `pairedEventId` is `null`, or a re-decidable `unknownBasisAcquisition`
   (`isReDecidableReceipt`: a null `amountMinor`, `basisProvenance: "unknown"`,
   a null `classification`). These are the shapes `getGroupCandidates` offers
   (`docs/design/field-lists/activity.md:85`) and `redecideReceiptForGroup`
   accepts, so a person can always reach the row that withheld the verdict. A
   `selfTransferOut` is not a receipt, an `acquisition` is not a group
   candidate, an inflow already paired by id is claimed, and a group member's
   `paired`-with-null-id inflow is claimed by its group: none of them withholds.
   The claim is read off the event's own pairing fields, so the pass needs no
   group store and takes no `transferGroups` parameter (ADR-0037).
3. **The withhold band is a whole multiple of the pair band.** `windowMs`
   stays the pair band, and `withholdWindowMs` is a second required member of
   `ProduceUnpairedOutflowDecisionsOptions` with no default in `packages/core`
   — the rule `windowMs` and `toleranceSats` already carry (ADR-0027).
   `apps/web/src/lib/db/wallet-receipts.ts` derives it as
   `WALLET_PAIRING_WINDOW_MS × WALLET_UNPAIRED_WITHHOLD_MULTIPLE` with the
   multiple `14`, so a pair-window calibration moves both bands and the
   withhold band can never be narrower than the pair band. The multiple's
   literal value is a calibration this change picks so the rule is exercised;
   #330 records the chosen widths against real statements.
4. **Why the two bands differ.** A false pair is cheap: the movement's rows are
   still there, a person dissolves the pair by hand, and after ADR-0089 the
   unlink is recorded as their own `dismissed` claim rather than as a search's
   outcome. A miss is expensive: ADR-0053 makes `unpaired` final, no later row
   re-decides it, and the accounting reads it as a disposal — holdings and cost
   basis drop, and nothing repairs them. So the band that withholds must be
   wider than the band that pairs, and it is the caller's to set.
5. **The gate keeps its order and nothing is stored.** The accounting-set gate
   is evaluated first and unchanged, so an outflow whose sources have not
   reached `occurredAt + windowMs` produces no decision whatever sits inside
   the withhold band. A withheld outflow is written nowhere — no event, no
   row, no flag — and a second call over the same inputs answers the same
   decisions; the pass stays pure and reads no clock, store or network
   (ADR-0004, ADR-0042).

## Consequences

- The guard lives in `packages/core/src/chain-state/produce.ts`, beside
  `isReDecidableReceipt` and after `hasCandidate`, and the pass gains
  `withholdWindowMs` on `ProduceUnpairedOutflowDecisionsOptions`.
- The withhold rule is held by `packages/core/src/chain-state/produce-unpaired.test.ts`
  — "withholds the verdict while an unclaimed receipt sits inside the withhold
  band", "blocks on a receipt outside the pair window but inside the withhold
  band, and only there", and "withholds only for a receipt the group panel
  could claim" — and the consolidation shape by the same file's "leaves six
  pending outflows pending beside a two-output consolidation" and "decides the
  same six outflows once no receipt is stored".
- The required parameter and the derived band are read in
  `apps/web/src/lib/db/wallet-receipts.ts`, which is the pass's one production
  caller, and `pnpm test:unit` and `pnpm typecheck` run the package.
- `docs/design/field-lists/activity.md` states the withhold condition beside
  the `unpaired` evidence and corrects its "reads the same `windowMs`" unknown
  to name both bands; `docs/design/field-lists/home.md`'s `pendingOutflow`
  paragraph and `docs/design/glossary.md`'s **Utxo** and **Pairing status**
  entries name it too. The group-candidate row is unchanged.
- No store, Dexie version, `docs/design/schema-versions.md` row, backup member,
  route, response shape or user-facing copy key is added: the withhold is a
  value over the log the pass already reads, and nothing leaves the device
  (ADR-0019, ADR-0026, ADR-0046).
- The widths are #330's to record: this change states the multiple and the
  reason it is wider than the pair band, and takes no position on the pair
  band's own calibration.
