# ADR-0131: Transaction hash is the primary pairing key

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-28
- Issues: #782
- Reads: ADR-0027 (`isCandidate`, the structural exclusions and the
  exactly-one-candidate rule), ADR-0092 (the caller-supplied bands and their
  width record), ADR-0098 (the measured band widths), ADR-0113 (the reopen
  rule and the amount-matching withhold), ADR-0042 (the `unpaired` verdict),
  ADR-0050 (`movedSatsOf` and the elected fee read once), ADR-0036 (the
  `spentByTxid` exclusion), ADR-0040 (the own-output net-shape exclusion),
  ADR-0053 (the floor shape), ADR-0090 (the withhold band),
  `packages/core/src/chain-state/produce.ts`,
  `packages/core/src/chain-state/produce.test.ts`,
  `packages/core/src/chain-state/produce-unpaired.test.ts`,
  `docs/design/glossary.md`, `docs/design/field-lists/activity.md`
- Supersedes: ADR-0027's band-only candidate clause in "Candidate selection and
  the two parameters":

  > Nothing else matches. `txid`, `externalId`, `description` or `counterparty`
  > equality neither adds nor removes a candidate; the two parameters are the
  > rule.

  and ADR-0092 §Decision 1's clause that the window and tolerance are "the
  whole of `isCandidate`'s two comparisons" and "decide whether the producer
  asserts a receipt–outflow match", only for pairs where both sides carry a
  non-null `txid`. ADR-0027's structural exclusions — including its
  `spentByTxid` exclusion (ADR-0036), the own-output net-shape exclusion
  (ADR-0040), the candidate statuses and the exactly-one-candidate rule — stand,
  as does ADR-0092's width record and ADR-0098's measured widths. No accepted
  record is edited.

## Context

`isCandidate` and `produceUnpairedOutflowDecisions`' `isOutputCandidate`
compared a `selfTransferOut` to a confirmed wallet output by the symmetric
24-hour window and the 10,000-sat tolerance alone. `LedgerEvent.txid` and the
stored output's `txid` already exist (ADR-0014, ADR-0036): a withdrawal that
came from an exchange statement or a wallet spend can name its transaction, and
a confirmed output always names its creating transaction. When both sides name
the same transaction, the hash equality is decisive evidence that the old band
ignored: equal hashes failed to pair when the statement clock or a split
amount fell outside the band, and unequal hashes could pair inside the band on
coincidental time and amount.

## Decision

1. **Non-null outflow transaction hashes decide by equality alone.** A
   confirmed output's `txid` is always a non-empty string (`utxoSchema`); when
   the outflow's `txid` is non-null, the output is a candidate only when
   `output.txid === outflow.txid`. Equal hashes make the output a candidate
   however far apart `occurredAt` and `blockTime` are and however far apart
   `movedSatsOf(outflow, feeReadingIds)` and `valueSats` are; unequal hashes
   refuse it even when both differences are inside the bands. The window and
   tolerance are not consulted for that pair.
2. **A null outflow hash falls back to the bands.** When `outflow.txid` is
   `null`, the existing symmetric, inclusive window
   (`|occurredAt − blockTime| <= windowMs`) and tolerance
   (`|movedSatsOf(outflow, feeReadingIds) − valueSats| <= toleranceSats`) decide
   exactly as before, with the elected fee read once (ADR-0050), the boundaries
   inclusive and the first millisecond or satoshi beyond refusing.
3. **Every structural and accounting rule stands.** The event must be a
   `selfTransferOut`, `pending` or `unpaired` with `pairedEventId === null`, not
   already claimed; the `spentByTxid` exclusion, the own-output net-shape
   exclusion (ADR-0040, ADR-0053), the exactly-one-candidate rule, the reopen
   path (ADR-0113), the withhold predicates and the withhold band's 14×
   derivation (ADR-0090) are unchanged. `produceUnpairedOutflowDecisions`' wallet
   output candidate test (`isOutputCandidate`) uses the same primary key, so an
   outflow with a hash-equal confirmed output outside the bands is not sealed
   `unpaired`, while a hash-mismatched output inside the bands does not prevent
   the verdict.
4. **The band widths do not move.** `WALLET_PAIRING_WINDOW_MS = 86_400_000` and
   `WALLET_PAIRING_TOLERANCE_SATS = 10_000` stay as declared and remain
   caller-supplied parameters with no core default (ADR-0092, ADR-0098). Hash
   equality neither reads nor rewrites either constant.
5. **No stored shape changes.** The key is derived from the existing `txid`
   fields; no store schema, Dexie version, `.zksats` member, route, response
   shape or UI copy is added (ADR-0019, ADR-0046).

## Consequences

- `packages/core/src/chain-state/produce.ts` extracts
  `matchesByTxidOrBand`, called by both `isCandidate` and `isOutputCandidate`
  after their structural exclusions.
- `packages/core/src/chain-state/produce.test.ts` holds the primary key:
  "pairs equal non-null transaction hashes outside the window and tolerance",
  "refuses unequal non-null transaction hashes inside the window and
  tolerance", "falls back to the inclusive window and tolerance when the
  transaction hash is null", "keeps the spentByTxid exclusion for a hash-equal
  output", "keeps the own-output net-shape exclusion for a hash-equal output",
  "writes nothing when two equal-hash outflows match one output" and "reopens a
  sealed outflow for a hash-equal output outside the bands".
- `packages/core/src/chain-state/produce-unpaired.test.ts` holds the unpaired
  candidate predicate: "uses the transaction hash as the primary wallet-output
  candidate key" keeps a hash-equal output outside the bands `pending` and lets
  a hash-mismatched output inside the bands seal `unpaired`.
- `docs/design/glossary.md` **Utxo** and **Pairing status**, and
  `docs/design/field-lists/activity.md`'s pair-candidate row and automatic-band
  note, state the hash primary key and the null-hash band fallback beside the
  unchanged structural rules; the manual pair-candidate set stays deliberately
  unfiltered.
- The bands stay at their measured widths and the withhold band keeps its 14×
  derivation, so ADR-0092 and ADR-0098 stand on widths and ADR-0113 stands on
  the reopen path, with only the match key changed for hash-carrying pairs.
