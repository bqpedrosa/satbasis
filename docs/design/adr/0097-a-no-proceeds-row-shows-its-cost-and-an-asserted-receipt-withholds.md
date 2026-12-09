# ADR-0097: A no-proceeds row shows its cost, and an asserted receipt withholds the verdict

- Status: Accepted
- Date: 2026-12-09
- Issues: #546, #541, #542
- Reads: ADR-0088 (the realised reading, its proceeds-null rule, its
  `unbackedSats` and coverage words, its per-realisation currency verdict, its
  "No FX" rule and §The card), ADR-0093 (§Decision, its predicate and its three
  sites, and §"Why it is not written `unpaired` — and where that stops"),
  ADR-0053 (`unpaired` is final), ADR-0090 (the withhold band), ADR-0042 (the
  candidate rule and the completed search), ADR-0034 (§"No FX" and the derived
  estimate as a value), ADR-0043 (a recorded zero is a figure), ADR-0033 and
  ADR-0050 (the draw, the partial-consumption floor and `unbackedSats`),
  ADR-0022 (the double count), ADR-0091 (`disposed`), ADR-0087 (a
  single-currency log), `packages/core/src/accounting/realised-pnl.ts`,
  `packages/core/src/chain-state/produce.ts`,
  `packages/core/src/chain-state/produce-unpaired.test.ts`,
  `apps/web/src/app/(app)/_components/portfolio-card.tsx`,
  `apps/web/src/app/(app)/_components/portfolio-card.test.tsx`,
  `apps/web/messages/en.json`, `docs/design/field-lists/home.md` and
  `docs/design/glossary.md`
- Answers: ADR-0088 §Non-goals' hand-off — "a later ticket that records a
  consideration may revisit it" — and ADR-0093 §"Why it is not written
  `unpaired`"'s closing sentence, "Whether the outflow may be disposed of while
  an asserted-basis receipt holds the same coins is not this change's question
  and this record takes no position on it." #546's two decisions of 2026-12-08
  answer both.
- Supersedes: ADR-0088 §The card's "The element shows `Portfolio.notComputed`
  when that set is empty", and ADR-0093 §"Why it is not written `unpaired` —
  and where that stops"'s two closing paragraphs — "Nothing in this record
  changes it" and "this record takes no position on it" — by clause. ADR-0088's
  reading, its no-FX rule and its non-goal against an invented consideration
  stand, ADR-0093's §Decision, its predicate and its three sites stand, and no
  accepted record is edited.

## Context

ADR-0088 makes `Realisation.proceedsMinor` and `gainMinor` `null` for a fee and
for an unpaired `selfTransferOut`, because no transfer carries `amountMinor` and
ADR-0043 refuses to read an absent field as a consideration of zero. Its §The
card then aggregates only the rows that record proceeds: a log whose only
realisations are fees or unpaired outflows renders `Portfolio.notComputed`, even
though each of those rows already carries the basis its drawn lots gave up
(`basisMinor`), the coverage of that draw and the sats no lot explained
(`unbackedSats`). ADR-0088's non-goal hands the missing reading to "a later
ticket", and #541 is that ticket's observation.

The same record's sibling, ADR-0093, leaves a second reading open. A receipt
carrying `basisProvenance: "estimated"` is not re-decidable, so it is outside
`isUnclaimedReceipt` and outside ADR-0090's withhold band, and ADR-0042's
candidate rule matches its own output only inside the pair window and the
tolerance. While that candidate holds, the outflow stays `pending`; once the
band lapses or the amounts fall outside the tolerance, `produceUnpairedOutflowDecisions`
writes `unpaired` — ADR-0053's final disposal — beside a receipt that still
holds the same coins, which is ADR-0022's double count read the other way.
ADR-0093 states the boundary and says it "takes no position on it". #542 is that
observation.

Both readings are now decided (2026-12-08): a no-proceeds row shows the cost it
carries, and the unpaired pass withholds its verdict while an asserted receipt
still holds the coins. This record states both, because both answer what the
portfolio card and the unpaired pass say about a row whose proceeds are null by
record.

## Decision

### 1. A no-proceeds row reads as a cost, never as a gain

`Realisation` is unchanged (ADR-0088): `proceedsMinor` and `gainMinor` stay
`null` for a fee, an unpaired outflow and a `disposed` outflow (ADR-0091), no
`−basis` figure is struck, and nothing is stored. The cost reading is struck
web-side from the fields the row already carries:

- the basis is the sum of `basisMinor` over the rows that record no proceeds in
  the card's currency, an unsigned fiat figure at minor scale in that currency;
- the sats no lot explained are the sum of their `unbackedSats`, a sats figure in
  its own line, rendered only while that sum is greater than zero — a `0` is not
  a figure to show and an absent one is never invented (ADR-0043);
- the caption is `Portfolio.realisedCost`, which names the figure as the cost
  basis of entries without recorded proceeds, and `Portfolio.realisedUnbacked`
  for the sats it could not cover. Neither carries a sign prefix, a direction
  icon or a gain colour, because neither is a gain.

### 2. The element's four states, and their precedence

Home's realised element (`portfolio-card.tsx`'s `realisedReading`) is one of
four states, decided in this order:

1. **A recorded-proceeds row in the card's currency wins.** The recorded-proceeds
   rows decide alone, exactly as ADR-0088 wrote them: the summed `gainMinor` when
   every one of them strikes a gain, `Portfolio.realisedWithheld` naming their
   `currenciesPresent` otherwise. A no-proceeds row neither adds to that figure
   nor withholds it.
2. **Otherwise the cost population** is the rows with `proceedsMinor === null`
   in the card's currency that carry a drawn-basis currency
   (`currenciesPresent.length > 0`). A fee, an `unpaired` outflow and a
   `disposed` outflow all qualify. A row whose every lot is unknown has an empty
   `currenciesPresent`; its sats are the coverage block's `coverageUnknown`, not
   this element's.
3. **A cost population whose drawn lots span a currency other than the card's
   withholds the reading whole**, naming the union through the existing
   `Portfolio.realisedWithheld` copy. No conversion, no cross-currency sum and no
   `−basis` figure (ADR-0034 §"No FX", ADR-0087).
4. **Otherwise the cost reading** is rendered as §1 states, and
   `Portfolio.notComputed` renders only when no row of either class is in the
   card's currency at all.

### 3. The unpaired pass withholds over a stored asserted receipt

`produceUnpairedOutflowDecisions` gains a fourth skip, read immediately before it
writes `unpaired`: while the stored log holds an `unknownBasisAcquisition` whose
`basisProvenance` is `"estimated"` and whose own confirmed output is still a
stored output of a wallet in `options.wallets`, the outflow stays `pending`. The
rule is `holdsAssertedReceipt` beside `hasWithholdableReceipt`, built from
`isAssertedReceipt` and `assertedReceiptIdentities` in
`packages/core/src/chain-state/produce.ts`.

The output is matched by `isOutputCandidate`'s structural clauses only, read
through `isStructurallyCandidate` — the output is not spent by the outflow's own
transaction (`outflow.txid === null || output.spentByTxid !== outflow.txid`) and
is not the outflow's own net-shape change output (`!isOwnOutputOfTheNetShape`)
— with `isInsideWindow` and `isInsideTolerance` deliberately removed. An outflow
whose moved sats are far outside `toleranceSats` and whose counterpart receipt
lies long past `windowMs` therefore still waits.

The receipt is tied to its output by the producer's own identity of that output
(`makeEventId`/`makeExternalId`), not by `utxos.linkedEventId`. A restore
replaces the chain rows, and `wallet-receipts.ts` links a row only for a
`create`/`replace` decision, which an `estimated` receipt never gets: the
restored receipt's output row comes back from a rescan with `linkedEventId:
null` while the receipt still holds its coins. The producer's identity survives
that because a backup stores the event's `id` and `externalId`, and the rescan
derives the same `${txid}:${vout}` from the same outpoint.

The withhold is a withhold, not a suppression: once the receipt is no longer
stored, and no candidate and no unclaimed receipt inside the withhold band holds,
the same outflow is written `unpaired` with `updatedAt` stamped. The pick is
deliberate: a false pair is repairable by hand and, after ADR-0089, a
`dismissed` claim of the person's own, while a miss writes `unpaired`, which
ADR-0053 makes final and the accounting reads as a disposal. A wrong withhold
costs a `pending` row a later pass revisits; a wrong `unpaired` cannot be taken
back.

### 4. The withhold is not the withhold band

ADR-0090's band and ADR-0093 §Decision 2's third bullet keep reading true.
`isUnclaimedReceipt`, `hasWithholdableReceipt` and `withholdWindowMs` keep their
two clauses, and `isOutputCandidate`'s behaviour is unchanged. Widening the band
would not carry this rule anyway: the band asks `isReDecidableReceipt`, which is
false for an `estimated` receipt, so no width of the band reaches the state. The
new rule is its own predicate, read before the `unpaired` write, and it holds
for a receipt that sits outside every band a caller passes.

## Consequences

- **The withhold's cases.** `packages/core/src/chain-state/produce-unpaired.test.ts`
  holds "withholds the unpaired verdict while a stored estimated receipt still
  holds the coins", "writes the outflow unpaired once the estimated receipt is
  no longer stored", "does not withhold for a receipt that is not asserted, or
  for an output this outflow spent or itself produced" and "withholds for a
  receipt no withhold band reaches". `pnpm --filter @zk-sats/core exec vitest run
  src/chain-state/produce-unpaired.test.ts --coverage.enabled=false` runs them
  from a fresh checkout.
- **The predicate.** `isAssertedReceipt`, `assertedReceiptIdentities` and
  `holdsAssertedReceipt` sit beside `isUnclaimedReceipt` and
  `hasWithholdableReceipt` in `packages/core/src/chain-state/produce.ts`, and
  `produceUnpairedOutflowDecisions` reads the fourth skip before its write.
- **The card's cases.**
  `apps/web/src/app/(app)/_components/portfolio-card.test.tsx` holds "renders
  the cost basis of a log whose only realisation is an unpaired outflow", "names
  the sats no lot explains beside the cost reading", "omits the unbacked line
  when the drawn basis explains every sat", "withholds the cost reading when a
  no-proceeds row draws another currency", "keeps the recorded-proceeds gain
  when a no-proceeds row sits beside it", "renders the no-disposal state when no
  no-proceeds row carries a basis currency", "reads the cost captions from the
  message catalogue" and "reads the no-disposal caption from the message
  catalogue".
- **The copy.** `apps/web/messages/en.json` carries `Portfolio.realisedCost` and
  `Portfolio.realisedUnbacked`; the component reads every caption through
  `useTranslations` and writes no string of its own (§7.5).
- **The specification.**
  `docs/design/field-lists/home.md`'s realised rows, its "figures that must not
  be confused" reading and its `pendingOutflow`/`unpaired` prose carry both
  decisions, and `docs/design/glossary.md`'s **Pairing status** `pending`
  parenthetical and **Utxo** entry carry the withhold reason. **Realised P&L**
  is left as written, because the row's fields and rules do not move.
- **Nothing stored.** No Dexie version, `.zksats` member or format version,
  `PAIRING_STATUSES` value, `PORTFOLIO_WARNING_KINDS` member, repository port,
  `apps/api` route or panel moves; `realised-pnl.ts` is not edited (ADR-0019,
  ADR-0020, ADR-0046).
- **No new writer.** No production module writes `basisProvenance: "estimated"`;
  the state is reached through the schema accepting the value and a restored
  `.zksats` (ADR-0093 §Decision 3).
- **No accepted record is edited.** This record supersedes ADR-0088 §The card's
  one `notComputed` sentence and ADR-0093's two closing paragraphs by clause;
  ADR-0093's §Decision, ADR-0090's band, ADR-0053's finality and ADR-0088's
  reading stand.

## Non-goals

- **Inventing a consideration** for a fee, an unpaired outflow or a `disposed`
  outflow so the element could strike a `−basis` gain or a signed realised
  delta (ADR-0043, ADR-0088).
- **A cause-level report** for an outflow an asserted receipt holds `pending`: no
  warning kind, cause copy, Activity panel or Home row. ADR-0093 files that as
  #497, and this record only stops the final verdict landing.
- **Widening the withhold band** to carry the withhold (ADR-0090, ADR-0093
  §Decision 2).
- **A stored field, version, `.zksats` member, warning kind, port member or
  route** for either reading.
- **A browser case for the new state.** The element's absent and withheld states
  are unit cases, and this change adds another state of the same element with no
  flow, route, navigation or gate; ADR-0088's Playwright case still holds the
  disposal figure.
