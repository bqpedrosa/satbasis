# ADR-0132: Automatic pairing of pending transfers by transaction hash

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-28
- Issues: #783
- Reads: ADR-0027 (`isCandidate`, the structural exclusions, the
  exactly-one-candidate rule and the pairing write shape), ADR-0032 (a statement
  import's trigger seam and its one `now` per batch), ADR-0036 (what a pending
  wallet outflow does when a statement import brings its other end), ADR-0037 (a
  movement group, its members and `readMovement`), ADR-0042 (the completed-search
  `unpaired` verdict), ADR-0050 (the elected fee read once and `unplacedSats`),
  ADR-0089 (`dismissed`), ADR-0091 (`disposed`), ADR-0113 (the reopen rule and
  its sealed limits), ADR-0131 (transaction hash is the primary pairing key),
  `packages/core/src/ledger/automatic-pairing.ts`,
  `apps/web/src/lib/db/automatic-pairing.ts`,
  `apps/web/src/lib/db/csv-import.ts`,
  `apps/web/src/lib/db/wallet-receipts.ts`,
  `docs/design/glossary.md`, `docs/design/field-lists/activity.md`
- Supersedes: ADR-0036 §"What a pending wallet outflow does when a statement
  import brings the other end"'s clause "Nothing automatic. An import runs each
  wallet's receipt pass and no counterparty search (ADR-0032), so a wallet
  outflow whose other end a later statement brings stays `pending` and a person
  pairs it. ADR-0007 and ADR-0027 Q3 govern; anything wider — an automatic
  search over imported events — is #200's." only where the statement-brought
  counterpart carries the same non-null `txid`; the rest of ADR-0036 stands,
  and no accepted record is edited.
- Adds to: ADR-0027, ADR-0032, ADR-0037, ADR-0050 and ADR-0131. The
  wallet-output producer, its candidate rule, its one-candidate rule and its
  write shape stand; manual pairing and its deliberately unfiltered candidate
  set stand; the sealed verdicts and group claims stand; and no schema, backup,
  relay or source-identity shape moves.

## Context

Pending transfers that name the same transaction hash stayed pending until a
person linked them by hand. A Strike `Send` outflow and the `Receive` inflow
recorded by another source both carry the same non-null `txid`, and the log
already held enough evidence to assert the pair, but the only automatic
producer was ADR-0027's wallet-output pass, which consumes confirmed wallet
outputs rather than transfer-to-transfer events. ADR-0131 established
non-null transaction-hash equality as the primary pairing key for that wallet
producer; this pass extends the same identity rule to pending transfer events
in both directions, with no band fallback when a hash is null.

## Decision

1. **A pure producer in `packages/core`.** `produceAutomaticPairing` takes the
   event log, the stored `transfer-groups` and a caller-supplied `now`, and
   returns only the updated events. It reads no clock, storage, DOM or network
   (ADR-0004, ADR-0006), and it mutates neither its input events nor its groups.

2. **Pending-only transfer subject.** The candidates are `selfTransferOut` and
   `selfTransferIn` events whose `pairingStatus` is `pending`, whose
   `pairedEventId` is `null`, whose `txid` is non-null and which no stored
   transfer group claims. `unpaired`, `dismissed`, `disposed`, already `paired`
   or otherwise linked transfers, group-claimed events, `acquisition`,
   `disposal` and `unknownBasisAcquisition` events are never candidates and are
   never written. No sealed verdict is reopened and no group is created,
   updated or removed (ADR-0037, ADR-0042, ADR-0089, ADR-0091, ADR-0113).

3. **Hash equality, uniqueness and movement acceptance.** Events are grouped by
   their non-null `txid`. A hash pairs only when it has exactly one eligible
   outflow and exactly one eligible inflow; two or more candidates on either
   side leave every candidate for that hash pending, with no partial pairing,
   and an unequal or null hash pairs nothing — there is no 24-hour or
   10,000-sat band fallback for flows without a hash (ADR-0131). The sole pair
   must also be accepted by `readMovement([outflow, inflow])`: an inflow above
   the outflow's net of the elected fee is refused and every candidate stays
   pending, while equality and a shortfall (`unplacedSats`) are accepted, with
   the elected fee read once through the existing reading (ADR-0050).

4. **The write shape.** An accepted pair writes `pairingStatus: "paired"`,
   reciprocal `pairedEventId` values — the inflow's id on the outflow and the
   outflow's id on the inflow, never an event's own id — and `updatedAt: now` on
   both events, carrying every other field unchanged (ADR-0012, ADR-0014,
   ADR-0027). A skipped, ambiguous or refused candidate receives no write at
   all.

5. **One store transaction, triggered after imports and wallet batches.** The
   local store helper reads the stored events and groups, runs the producer
   with the caller's `now`, and when at least one update exists writes every
   updated event in one Dexie `rw` transaction through `upsertEvents`; no pair
   opens no transaction, and a failed write aborts the transaction so no
   candidate is partially paired. It runs after every Strike or Coinbase
   statement CSV import — including an import with zero wallet sources — and
   after every wallet receipt/outflow batch that wrote events, using the batch's
   own `now`. The existing ledger query-cache invalidation seams remain the
   hooks' (`QUERY_KEYS.ledger.all` on statement intake and wallet scan
   settlement) (ADR-0032, ADR-0050).

6. **Manual pairing and the wallet-output producer stay unchanged.** The new
   pass is additive: `pairLedgerEvents`, `pairStoredLedgerEvents`,
   `produceWalletOutputDecisions` and `produceWalletPassDecisions` keep their
   current rules, the manual pair-candidate set remains deliberately unfiltered,
   and null-hash flows remain pending for manual pairing or the existing wallet
   producer's bands.

## Non-goals

- Filtering or changing the manual pair-candidate set.
- Changing the wallet-output producer or its band widths.
- Adding a band fallback for automatic transfer-to-transfer pairing when a
  `txid` is null.
- Reopening `unpaired`, `dismissed`, `disposed` or `paired` rows, or touching
  transfer groups.
- Changing fee-reading or movement rules, or any Dexie schema version, `.zksats`
  backup member or format version, relay route or source-identity scheme
  (ADR-0019, ADR-0020, ADR-0021).

## Consequences

- The pure producer and its full rule matrix live in
  `packages/core/src/ledger/automatic-pairing.ts` and
  `packages/core/src/ledger/automatic-pairing.test.ts`; the store helper and
  its unique-pair, zero-write and rollback cases live in
  `apps/web/src/lib/db/automatic-pairing.ts` and
  `apps/web/src/lib/db/automatic-pairing.test.ts`.
- The statement-import trigger is exercised by
  `apps/web/src/lib/db/csv-import.test.ts` (Strike and Coinbase, zero wallet
  sources, mismatched/null hashes, ambiguity and a failed pairing write) and
  `apps/web/src/hooks/use-source-intake.test.tsx`; the wallet-batch trigger and
  the ledger invalidation are exercised by
  `apps/web/src/lib/db/wallet-receipts.test.ts` and
  `apps/web/src/hooks/use-wallet-scan.test.tsx`.
- The browser scenario that imports two sources carrying a Send and a Receive
  with one transaction hash and no wallet source is
  `apps/web/playwright/automatic-pairing.spec.ts`.
- `docs/design/glossary.md` and `docs/design/field-lists/activity.md` state the
  automatic pending-only pass beside the unchanged wallet-output and manual
  pairing rules, and that null-hash flows remain pending for manual pairing.
