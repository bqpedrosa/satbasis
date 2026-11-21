# ADR-0032: A statement import runs each wallet's receipt pass

- Status: Accepted
- Date: 2026-10-23
- Issues: #225
- Adds a trigger to: ADR-0027. It does not supersede it: the producer, its
  mapping, its Q1 guard and its two provisional parameters are unchanged.

## Context

ADR-0027's Q1 repair re-decides a receipt the producer itself wrote, once exactly
one candidate withdrawal now exists. Its only trigger was a wallet scan:
`runWalletScan` calls `recordWalletReceipts`, and nothing else did. An output
scanned before the statement accounting for its withdrawal therefore kept an
`unknownBasisAcquisition` beside a later `pending` `selfTransferOut`, and ADR-0027
says in its own words that no user action could undo it.

For a monthly statement this is the steady state rather than an edge case: sats
arrive on the 2nd and the statement is exported after month end. The statement
import is the moment the missing candidate enters the ledger, and it was the one
moment nothing ran the pass.

Two constraints from ADR-0027 bound the answer. The pass covers **one wallet's
rows** as a contract, not a filter, because a mixed array would label another
wallet's outpoint with the named wallet's `sourceId`/`sourceLabel` and the
first-writer rule makes that permanent. And the candidate selection reads an
event log that already holds the withdrawal, so the pass has to run after the
merge rather than beside it.

## Decision

After a Strike statement import has stored its events and deposits and stamped
the delivery, the import runs `recordWalletReceipts` once for every stored
`kind: "wallet"` source.

- **Sequential, one wallet at a time.** Each pass writes `db.events`, and the
  next must see those writes: the first-writer rule for `sourceId`/`sourceLabel`
  and the two-wallets-one-descriptor rule both depend on it. A wallet whose pass
  throws does not stop the remaining wallets.
- **One `now` and one `settlementCurrency` read for the batch.** Both come from
  the submission, so every receipt and pairing the import writes carries the
  stamp the statement does, and the currency is the preference in force at the
  import (ADR-0027 Q2).
- **The pass stays per-wallet.** The import loops over the ledger's wallet
  sources and gives each pass only its own wallet's id, label and stored
  outputs. It adds no matching, candidate-selection or re-decision logic of its
  own; the receipt comes from the same producer a scan uses (ADR-0027).
- **An import is evidence of a candidate, never of a completeness claim.** It
  writes no `pairingStatus: "unpaired"`: an outflow the passes find no candidate
  for stays `pending` with its `updatedAt` untouched, because no search has
  completed over it (ADR-0007, ADR-0027 Q3). #200 owns that writer and its
  evidence rule.
- **No chain query and no chain observation.** The import reads the stored
  `utxos` rows and the stored event log, constructs no chain-query port and
  writes no address row or observed output field. The one `utxos` write is the
  `linkedEventId` link ADR-0027 requires every pass to record (ADR-0026).
- **A wallet whose pass fails reports the import's own refusal.** The statement,
  its deposits, its delivery stamp and its per-file report are stored; only that
  wallet's receipts are missing. ADR-0028 governs the refusal — it names which
  part survived rather than reusing ADR-0024's shared message, which means
  nothing was written and invites a retry this control cannot honour. The
  trigger is the new fact; the refusal rule is not. A partly-stored import never
  reaches the shared storage message.

`StrikeCsvSubmission`'s success variant carries `receiptFailures` beside
`reports`: one `{ sourceId, label }` per failed wallet, in visit order, empty on
a clean import. No refusal variant is added.

## Consequences

- A receipt scanned before its withdrawal was imported is repaired by the
  import itself, with no rescan and no manual action.
- Re-submitting the same statement is a duplicate import, not a repair: the
  re-decision is idempotent and a further pass sees a transfer at that id and
  emits nothing (ADR-0027).
- The recovery for a wallet whose pass failed is a later scan of the same
  wallet, which the import control's copy does not promise.
- The producer's matching rule and its provisional 24 h / 10,000 sats parameters
  stay #183's; this record adds a caller, not a rule (ADR-0027, ADR-0015).
- The order in which the wallets are visited stays the sources store's; the
  per-wallet contract and sequential execution are what the design fixes.
- `docs/design/field-lists/sources.md` states the refusal and what the screen
  shows, and `docs/design/glossary.md`'s **Pairing status** entry no longer says
  an import writes `pending` only.
