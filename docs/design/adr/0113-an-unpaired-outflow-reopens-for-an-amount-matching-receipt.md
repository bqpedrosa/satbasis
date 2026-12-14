# ADR-0113: An unpaired outflow reopens for an amount-matching receipt

- Status: Accepted
- Date: 2026-12-14
- Issues: #624
- Reads: ADR-0027 (the candidate rule, `isReDecidableReceipt` and the
  in-place replacement), ADR-0032 (a statement import runs each wallet's
  receipt pass), ADR-0033 and ADR-0050 (one movement, the elected fee read
  once), ADR-0042 (the completed-search verdict), ADR-0053 (the floor
  shape's candidacy), ADR-0089 (`dismissed`), ADR-0090 (the withhold band),
  ADR-0091 (`disposed`), ADR-0092 and ADR-0098 (the pairing bands),
  ADR-0093 (a stored `estimated` basis is not re-decidable), ADR-0097 (an
  asserted receipt's own withhold), `packages/core/src/chain-state/produce.ts`,
  `apps/web/src/lib/db/wallet-receipts.ts`
- Supersedes: ADR-0042 §Decision "The subject"'s pending-only subject and
  its sentence "An `unpaired` row is final here", and §Consequences' bullet
  "A source added later does not revert a verdict"; ADR-0053 §Decision "The
  rule is not narrowed and no parameter is re-tuned"'s sentences that
  `isCandidate` requires `pairingStatus === "pending"` and that an outflow
  that has gone `unpaired` never pairs again automatically; and ADR-0090
  Decision 1's time-bounded, amount-agnostic withhold
  `[occurredAt, occurredAt + withholdWindowMs]` — for the amount-matching
  re-decidable case only. The accounting-set gate, candidate set and write
  in ADR-0042 stand, as do ADR-0053's floor-shape reasoning and ADR-0090's
  band for the receipts it describes. No accepted record is edited.

## Context

Pairing depended on whether the wallet was scanned before or after the
statement was imported. A scan-first receipt is decided as an unknown-basis
lot; when the statement later creates the matching outflow, ADR-0027's
re-decision replaces the receipt in place — but only while the outflow is
still `pending`. Once a completed search sealed the outflow `unpaired`
(ADR-0042), `isCandidate`'s pending-only subject refused it forever, and
ADR-0090's withhold expired fourteen days after the outflow, so a matching
receipt sitting in the log could not hold the verdict either. On the
maintainer's own data, ten Coinbase outflows read `unpaired` while the
wallet held outputs matching each within 1,042 sats and 1.2 hours — inside
both bands the whole time. The order a person happened to scan and import
in decided the accounting.

## Decision

1. **No outflow is sealed while an amount-matching re-decidable receipt
   exists, however long ago it occurred.** `produceUnpairedOutflowDecisions`
   gains a predicate beside `hasWithholdableReceipt`, mirroring ADR-0097's
   `holdsAssertedReceipt` shape: a stored event satisfies
   `isReDecidableReceipt` and
   `|movedSatsOf(outflow, feeReadingIds) − receipt.sats| <= toleranceSats`,
   with ADR-0050's elected fee read once. There is no window on the
   receipt's date, no dependence on `now`, no source predicate and no
   structural output tie. This withhold, not a pairing: a receipt outside
   the 24 h pair window holds the verdict `pending` without pairing,
   because a wrong withhold costs a `pending` row a later pass revisits
   where a wrong `unpaired` is the disposal reading this record removes.
   ADR-0090's band stands for the amount-agnostic group candidates it
   describes (a `pending` `selfTransferIn`), and ADR-0097's asserted
   withhold keeps its own case.
2. **A sealed outflow is a candidate again.** `isCandidate` admits
   `pairingStatus === "pending" || pairingStatus === "unpaired"`, both with
   `pairedEventId === null`. Every other clause stands verbatim: the
   structural exclusions (not the outflow's own transaction's spend, not
   its own net-shape change output — ADR-0053's floor shape, untouched),
   `|occurredAt − blockTime| <= windowMs`,
   `|movedSatsOf − valueSats| <= toleranceSats`, and the exactly-one-candidate
   rule, so a receipt with more than one candidate still writes nothing.
   `decideOutput` needs no change: a stored re-decidable receipt is replaced
   in place with the pair's `updatedAt` and every carried field preserved.
3. **The trigger already exists and does not move.** A statement import runs
   each wallet's receipt pass (`submitStatementCsv` →
   `runWalletReceiptsBatch` → `recordWalletReceipts`, ADR-0032) and a wallet
   scan drives the same call, so both reopen a sealed outflow on the pass
   that follows the evidence landing. `csv-import.ts` still only parses,
   merges and stores.
4. **What does not reopen.** `paired`, `dismissed` (ADR-0089) and `disposed`
   (ADR-0091) are never candidates. A receipt with an asserted (`estimated`)
   basis is not re-decidable (ADR-0093 stands at every site): it neither
   pairs through the reopened path nor counts in Decision 1's withhold.

## Consequences

- `packages/core/src/chain-state/produce.test.ts` holds the reopen:
  "reopens a sealed outflow when a re-decidable receipt matches on amount",
  the scan-first regression pin "re-decides a stored unknown-basis receipt
  into a pair when the matching outflow lands later", and "writes nothing
  for a reopened outflow with more than one candidate".
- `packages/core/src/chain-state/produce-unpaired.test.ts` holds the
  withhold: "does not seal an outflow unpaired while a re-decidable receipt
  matches on amount", with its outside-tolerance twin sealing exactly as
  before.
- `apps/web/src/hooks/use-source-intake.test.tsx` holds the trigger:
  "reopens a sealed outflow to a scanned receipt when the imported statement
  brings its withdrawal". `apps/web/src/lib/db/wallet-receipts.test.ts`
  holds the statuses that never reopen and the `estimated` exclusions.
- `apps/web/playwright/portfolio.spec.ts` reads the pair end to end as one
  movement at the elected fee (ADR-0033, ADR-0050), not as a disposal.
- The bands are unchanged: `windowMs = 86_400_000` and
  `toleranceSats = 10_000`, caller parameters with no core default
  (ADR-0027, ADR-0092, ADR-0098), and `WALLET_PAIRING_WINDOW_MS × 14` still
  derives the ADR-0090 withhold band in
  `apps/web/src/lib/db/wallet-receipts.ts`.
- Nothing is stored for the new behaviour: no Dexie version, `.zksats`
  member or format change, `PAIRING_STATUSES` value, copy key or panel
  (ADR-0019, ADR-0046). A reopened pair folds exactly as a first-time pair
  does. The known cost is Decision 1's asymmetry stated there: a
  structurally excluded or out-of-window amount-matching receipt holds its
  outflow `pending` indefinitely, where the pass renders that state rather
  than a disposal.
- `docs/design/glossary.md`'s **Pairing status** and
  `docs/design/field-lists/activity.md`'s `unpaired` evidence state the new
  conditions beside the ones they replace, following ADR-0090's shape.
