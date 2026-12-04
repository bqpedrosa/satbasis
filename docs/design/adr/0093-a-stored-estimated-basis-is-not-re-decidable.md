# ADR-0093: A stored estimated basis is not re-decidable

- Status: Accepted
- Date: 2026-12-04
- Issues: #282, #497
- Reads: ADR-0027 (§Q1's guard, its "the user has spoken" clause and its
  "Warning for #32"), ADR-0034 (the estimate is a value and never an event),
  ADR-0022 (the double count the repair exists to prevent), ADR-0042 (the
  candidate rule and the completed search), ADR-0090 (the withhold band's
  receipt clause), ADR-0041 and ADR-0077 (the two warnings), ADR-0053
  (`unpaired` is final), ADR-0091 (`disposed`), ADR-0020 (the restore path),
  ADR-0019 (no version is taken), `packages/core/src/chain-state/produce.ts`,
  `packages/core/src/chain-state/produce.test.ts`,
  `packages/core/src/contract/index.ts`,
  `packages/core/src/accounting/walk.ts`,
  `packages/core/src/accounting/composition.ts`,
  `docs/design/glossary.md`, `docs/design/field-lists/home.md`,
  `docs/design/field-lists/activity.md` and `apps/web/messages/en.json`
- Answers: ADR-0027 §Q1's hand-off — "if #32 chooses to persist, revisiting this
  guard is a person's decision under Q1, not something a later change may
  assume" — and ADR-0034's "the receipt stays re-decidable". #338 decided
  before this change that the guard stands. ADR-0034's rule (no estimate is
  written as an event) stands, and this record decides only what a stored one
  means.
- Supersedes: none. ADR-0027, ADR-0034, ADR-0042, ADR-0090 and ADR-0091 are
  quoted and left as written.

## Context

The producer's test for a receipt it may still touch is
`isReDecidableReceipt` (`packages/core/src/chain-state/produce.ts:189-195`):

```ts
export const isReDecidableReceipt = (
  event: LedgerEvent,
): event is UnknownBasisAcquisitionEvent =>
  event.type === "unknownBasisAcquisition" &&
  event.amountMinor === null &&
  event.basisProvenance === "unknown" &&
  event.classification === null;
```

A receipt the producer wrote carries all three blanks. A receipt carrying
`basisProvenance: "estimated"` fails the second comparison, so every pass that
reads the predicate leaves it alone. ADR-0027 §Q1 records that consequence as a
warning rather than a decision:

> **Warning for #32.** The guard treats `basisProvenance: "estimated"` as "the
> user has spoken". If #32's engine persists an estimate onto an unknown-basis
> receipt, the repair window closes at the first valuation, and an output
> scanned before its statement import keeps its double count. #32 should
> estimate in memory, or re-check re-decidability before persisting. No
> production code writes `estimated` today, so the guard cannot fire wrongly
> now; if #32 chooses to persist, revisiting this guard is a person's decision
> under Q1, not something a later change may assume.

ADR-0034 writes the other half: the derived estimate is "a value and never an
event", and that is why "the receipt stays re-decidable". Both sentences are
about the estimate in a reading. Neither answers what a stored `estimated`
provenance means, and the tree already accepts one: `BASIS_PROVENANCES`
(`packages/core/src/contract/index.ts:17-23`) lists `estimated` beside
`unknown`, `recorded`, `user` and `paired`, so an event whose provenance is
`estimated` parses, and ADR-0020's restore carries stored events into the log
after that parse. The value is therefore reachable — through a backup rather
than through a writer this tree has, which §Decision 3 states — and the guard
that meets it is the one #338 decided stands.

## Decision

1. **A receipt whose stored `basisProvenance` is `"estimated"` is not
   re-decidable.** A stored basis is a value someone asserted: it is not the
   blank the producer writes, and the producer may only repair a receipt it
   wrote and nobody has since touched. Rewriting a receipt whose basis has been
   asserted would overwrite a figure a person or a producer put there, and it
   would do so on the strength of a fresh guess about the same coins. The
   record therefore leaves such a receipt exactly where it is — no replacement,
   no pairing, no second receipt — and the outflow a pair would have linked
   stays as it was. The repair ADR-0027 §Q1 exists for, ADR-0022's double count
   read as a disposal on one side and an acquisition on the other, is not
   permitted over an asserted basis; leaving the receipt in place is the
   cheaper of the two wrongs, because it destroys no value a person recorded.

2. **One predicate, three paths.** The guard is read at three sites, and the
   `estimated` receipt is excluded from all of them:

   - `decideOutput`'s in-place replacement inside `produceWalletOutputDecisions`
     (`packages/core/src/chain-state/produce.ts:327`) — a stored receipt that is
     not re-decidable yields no decision at all;
   - `redecideReceiptForGroup`
     (`packages/core/src/chain-state/produce.ts:257-269`, reading the predicate
     at `packages/core/src/chain-state/produce.ts:261`) — the group write cannot
     convert it into a transfer;
   - `isUnclaimedReceipt` (`packages/core/src/chain-state/produce.ts:760-764`),
     which `hasWithholdableReceipt`
     (`packages/core/src/chain-state/produce.ts:766-779`) uses — the withhold band
     counts an unclaimed `selfTransferIn`
     or a *re-decidable* receipt, so an `estimated` receipt is not a receipt the
     band withholds a verdict for.

   So the receipt is not replaced, not a group candidate, and not a withhold.
   That third exclusion is the one a reader is most likely to get wrong, and
   §The state a person sees states what actually holds the outflow open.

3. **Reachability: the clause guards a path nobody has built, not a state that
   cannot exist.** No production module writes an event whose provenance is
   `"estimated"`. The assignments of the literal in `apps/web/src` and
   `packages/core/src` are outside production paths, and include the backup
   fixture `apps/web/src/test/backup-fixtures.ts:136` and the accounting fixtures
   `packages/core/src/accounting/fixtures/opening-and-order.json:19` and
   `packages/core/src/accounting/fixtures/opening-and-order.json:120`, which only
   `golden.test.ts` and `value-series.test.ts` import.
   `packages/core/src/accounting/basis.ts:74-75` and
   `packages/core/src/accounting/realised-pnl.ts:51` and
   `packages/core/src/accounting/realised-pnl.ts:66` derive an
   `estimated` *kind* by reading a stored provenance or a stored amount, and
   write a provenance onto no event (ADR-0034). But `BASIS_PROVENANCES`
   accepts the value and a restored `.zksats` (ADR-0020) can carry one into the
   log, so the guard a person is looking at is the one that meets a receipt a
   backup produced. This record decides that encounter; it does not claim this
   tree produces it.

## The state a person sees

The outflow the pair would have made stays `pending`. The lot walk counts a
`pending` `selfTransferOut` in `pendingOutflowSats` and `pendingOutflowEventIds`
(`packages/core/src/accounting/walk.ts:405-406`), `toWarnings` turns a non-zero
count into one `pendingOutflow` row
(`packages/core/src/accounting/composition.ts:215-224`), and Home renders it with
`count` and no `sourceId` or `label`
(`docs/design/field-lists/home.md:102`), linking to `/activity`. The copy is
`Portfolio.warnings.pendingOutflow`, "# outgoing transfer(s) are still counted
as yours" (`apps/web/messages/en.json:620`), and it names no cause: the row
says the sats are still the person's, not why the transfer never paired
(ADR-0041). A `pending` outflow is ADR-0033's provisional case: its sats —
the fee included — stay in the holdings, its lot stays open, and nothing
realises, so the state is not a loss, it is an unmade decision.

Activity's row reaches the same state from the other side: the movement carries
the event's own `pairingStatus` (`docs/design/field-lists/activity.md:83`), so
the `pending` outflow reads as pending there too and no screen says why it will
not pair (#497). The two screens read one engine state.

The other wallet warning does not see it. ADR-0077's `walletUnlinkedOutput`
population is a stored output whose `linkedEventId` is null, or names an id
neither a stored event nor a `deleted-events` tombstone holds
(`docs/design/field-lists/home.md`, ADR-0063); here the output's `linkedEventId`
resolves to the stored receipt, so the output is decided and the outflow is what
is stuck.

Neither panel offers the repair. The pair panel's candidates are events of the
opposite transfer type with a null `pairedEventId`
(`docs/design/field-lists/activity.md:85`) — an `unknownBasisAcquisition` is not
transfer-shaped and is not offered — and the group panel's candidates are open
transfers plus *re-decidable* receipts
(`docs/design/field-lists/activity.md:86`), which an `estimated` receipt is
not. What a person can write instead is ADR-0091's declaration:
`declareLedgerDisposal` (`packages/core/src/ledger/index.ts:138`) takes a
`selfTransferOut` whose `pairingStatus` is `pending` and whose `pairedEventId`
is `null` and records `disposed`, which the lot walk consumes as a disposal, so
the warning stops counting it and the realisation carries no recorded proceeds
and no gain. That is a claim about the outflow; it does not settle the receipt,
which stands where it is. The record names the claim and does not recommend it —
whether the sats left the person's control is theirs to say, and the pair that
would have answered it is the one the guard refuses.

## Why it is not written `unpaired` — and where that stops

`produceUnpairedOutflowDecisions` walks every `pending` outflow and, in order,
skips it when the accounting window is not complete
(`packages/core/src/chain-state/produce.ts:828`), skips it when a candidate
exists (`packages/core/src/chain-state/produce.ts:832`), skips it when the
withhold band holds a receipt
(`packages/core/src/chain-state/produce.ts:836`), and otherwise writes `unpaired`
(`packages/core/src/chain-state/produce.ts:842`). ADR-0042's candidate rule is
what stops the write here: any candidate at all leaves the outflow `pending`
(`docs/design/glossary.md`), and the receipt's own confirmed output is still a
stored output of the wallet that `isOutputCandidate`
(`packages/core/src/chain-state/produce.ts:743-758`) matches by the pair band
and the tolerance — for an outflow whose `txid` is null or is not the
transaction that spent that output — so `hasCandidate`
(`packages/core/src/chain-state/produce.ts:780-806`) finds it.

This is *not* ADR-0090's withhold band. `isUnclaimedReceipt`
(`packages/core/src/chain-state/produce.ts:760-764`) asks
`isReDecidableReceipt`, which is false for an `estimated` receipt, so the band
has no clause over it. A record that named the band as the reason would tell a
reader that a wider band, or a completed search, changes this state; nothing in
either does.

The boundary is stated rather than left to a "never": the candidate rule holds
the outflow `pending` only while a candidate exists. Once the pair band lapses,
or the amounts fall outside the tolerance, there is no candidate — and the band
that would have withheld the verdict counts no unclaimed receipt here — so the
pass writes `unpaired`, ADR-0053's final disposal, over the outflow while the
receipt stands. That is ADR-0022's double count read the other way: the sats are
a disposal on one side and an acquisition on the other. Nothing in this record
changes it, and the report §The report gap files does not cover it either: its
population is a `pending` outflow beside a stored `estimated` receipt, and a
row already written `unpaired` is not that.
What this record decides is only that the receipt is not re-decided. Whether
the outflow may be disposed of while an asserted-basis receipt holds the same
coins is not this change's question and this record takes no position on it.

## The report gap

No member of `PORTFOLIO_WARNING_KINDS`
(`packages/core/src/contract/index.ts:449-457`) — `unknownBasis`,
`pendingOutflow`, `backupAge`, `syncError`, `underivedSpend`,
`walletUnlinkedOutput`, `walletShortWalk` — names a stored `estimated` receipt
as the reason an outflow never pairs. The count ADR-0041 defines reaches the
outflow and names no cause, ADR-0077's population excludes it by construction,
and neither panel offers the repair, so a person sees a transfer that will not
pair and nothing that says why. The gap is *reason-level*, not a state no
surface reaches.

That report is **#497**, filed with its own acceptance criteria and
out-of-scope section. It chooses its own surface — a warning kind, a cause on
the `pendingOutflow` row, or an Activity-side explanation — and this record
deliberately does not: the shape, the copy and the case are that change's
design. What this record fixes is the premise that change works from, and the
one rule it may not break: the cause it names is the stored `estimated` basis,
never the withhold band.

## Consequences

- The verdict is pinned by the case "skips the output once the user has decided
  what the receipt was" at
  `packages/core/src/chain-state/produce.test.ts:1250-1270`, whose skipped set
  holds `{ basisProvenance: "estimated" }` beside a non-null `amountMinor`, a
  `basisProvenance: "user"`, `"recorded"` and `"paired"`, and a
  `classification: "gift"`. The case is unchanged by this record; it is the
  executable half of the decision and the record names it so the next reader
  finds the verdict enforced rather than asserted.
- The predicate and its three sites are
  `packages/core/src/chain-state/produce.ts:189-195`, and the callers at
  `packages/core/src/chain-state/produce.ts:327`,
  `packages/core/src/chain-state/produce.ts:257-269` and
  `packages/core/src/chain-state/produce.ts:760-764`.
- The reachability paths are `BASIS_PROVENANCES` at
  `packages/core/src/contract/index.ts:17-23` and ADR-0020's restore; the
  assignments outside production include the backup fixture
  `apps/web/src/test/backup-fixtures.ts:136` and the accounting fixtures
  `packages/core/src/accounting/fixtures/opening-and-order.json:19` and
  `packages/core/src/accounting/fixtures/opening-and-order.json:120`, and
  `packages/core/src/accounting/basis.ts` and
  `packages/core/src/accounting/realised-pnl.ts` derive the `estimated` kind
  without writing a provenance.
- The warning the state reaches is `pendingOutflow`
  (`packages/core/src/accounting/walk.ts:405-406`,
  `packages/core/src/accounting/composition.ts:215-224`,
  `docs/design/field-lists/home.md:102`), the warning it does not reach is
  `walletUnlinkedOutput` (ADR-0077), and the panels that do not offer the repair
  are `docs/design/field-lists/activity.md:85-86`.
- The specification already states the predicate and needs no edit:
  `docs/design/glossary.md` qualifies the receipt as re-decidable,
  `docs/design/field-lists/home.md` names the population and the copy, and
  `docs/design/field-lists/activity.md` names the two panel candidate sets. This
  record adds the reason those sentences do not carry; it changes none of them.
- Nothing else moves. No production source, test, Dexie version,
  `docs/design/schema-versions.md` row, `.zksats` member or format version,
  `PAIRING_STATUSES` value, `PORTFOLIO_WARNING_KINDS` member or route is added
  or changed (ADR-0019). This record writes no code, and a version taken for a
  clause nobody's writer produces would be a change to the format for nothing.
- The missing report is #497 and this record implements none of it.

## Non-goals

- **The report's surface.** A new warning kind, a cause on the `pendingOutflow`
  row, or an Activity-side explanation — its copy, its unit case and its
  rendering case — is #497's.
- **Persisting a derived estimate.** Refused by ADR-0034, which records the
  estimate as a value in a reading and never as an event. Nothing here adds a
  writer that would produce `estimated`.
- **A write path for a user-entered basis.** A different act, and no decision
  here obliges one; #282's out-of-scope records that it does not.
- **The withhold band's width or rule.** ADR-0090 and ADR-0092 stand as
  written.
- **Re-deciding an `estimated` receipt or writing `paired`/`unpaired` over it.**
  ADR-0027 §Q1's guard stands, which is the whole of this decision.
- **Editing an accepted record.** The log is append-only, so ADR-0027 §Q1's
  warning, ADR-0034, ADR-0042, ADR-0090 and ADR-0091 are answered and left as
  written.
