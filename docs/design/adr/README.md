# Architecture Decision Records

Short, dated, append-only records of decisions and why they were made. An ADR is
not edited after it is accepted; a later decision supersedes it with a new ADR
that names it. The current specification stays in `docs/design/`, not here.

A record's §Consequences must name evidence a reader can open: a path in the
tree, a test, or a command a fresh checkout carries. What exists only while a
run lives — a `.factory/runs/<id>/…` file, a chat — is not evidence, and an
issue points to where work lives without proving a claim. The rule binds this
log's records from here on, read off their `Date:` lines, so an earlier record
is before it rather than in breach; ADR-0047 is the one record whose cited
evidence no checkout holds, and #319 is where that sentence was superseded.

| ADR | Decision |
| --- | --- |
| [0001](0001-strike-csv-tokenizer.md) | Tokenize exchange CSVs with papaparse behind one core wrapper |
| [0002](0002-strike-csv-is-the-ledger.md) | The Strike statement is the ledger of record; the API is enrichment |
| [0003](0003-deposits-are-reconciliation-records.md) | A Strike deposit is a reconciliation record, not a ledger event |
| [0004](0004-core-is-pure.md) | `packages/core` stays pure and dependency-thin |
| [0005](0005-ledger-event-is-a-discriminated-union.md) | `LedgerEvent` is a Zod discriminated union in core |
| [0006](0006-schema-ownership.md) | Domain schemas live in core; transport schemas live in apps/api |
| [0007](0007-send-classification-deferred-to-pairing.md) | A Send's final classification is deferred to transfer pairing |
| [0008](0008-one-exchange-package.md) | One exchange package, not one per exchange |
| [0009](0009-field-list-before-core-schemas.md) | Consolidate the contract and field list before deriving core schemas |
| [0010](0010-drop-withdrawal-and-fee.md) | Drop `withdrawal` and `fee` from the ledger event taxonomy |
| [0011](0011-union-ships-all-five-variants.md) | The `LedgerEvent` union ships all five variants up front |
| [0012](0012-ledger-event-variant-fields.md) | `LedgerEvent` variant fields and sync metadata |
| [0013](0013-no-mock-drift-test.md) | No mock drift test |
| [0014](0014-event-identity-and-reimport-merge.md) | Event identity requires an external id; re-import merges by field ownership |
| [0015](0015-pairing-heuristic-deferred.md) | The transfer-pairing heuristic is deferred to #33 |
| [0016](0016-repository-port-shape.md) | The repository port carries events and deposits, in domain terms |
| [0017](0017-demo-data-and-the-mock-boundary.md) | Demo data lives in core fixtures; MSW mocks only surviving network boundaries |
| [0018](0018-ledger-port-cursor-query.md) | The ledger port gains a cursor query on `(occurredAt, id)` |
| [0019](0019-append-only-schema-versions.md) | Dexie schema versions are append-only; the register is [`docs/design/schema-versions.md`](../schema-versions.md) |
| [0020](0020-zksats-v1-backup-format.md) | The `.zksats` v1 backup format: a versioned, AAD-bound header and an AES-256-GCM payload |
| [0021](0021-restore-replaces-local-state.md) | Restore replaces the local stores in one transaction, after an encrypted export of the current data |
| [0022](0022-an-inbound-strike-row-is-a-pending-self-transfer.md) | An inbound Strike row is a `selfTransferIn` left `pending`, never realised |
| [0023](0023-a-source-is-an-account.md) | A `Source` is the account; a feed is an intake. `sourceId`/`sourceLabel` are local-owned |
| [0024](0024-storage-durability-and-backup-staleness.md) | Persistence is requested once, write failures surface where they happened, and Home derives the backup-age warning |
| [0025](0025-the-chain-query-relay.md) | The chain-query relay is one `ChainPort` over an Esplora adapter, guarded by an allowlist, a per-process rate limit and a server-side origin check, logging a per-process-salted client hash and never the path or address |
| [0026](0026-chain-state-is-derived.md) | Chain state is derived, disposable and excluded from the backup; schema version 4 stores it per wallet |
| [0027](0027-a-wallets-outputs-become-ledger-decisions.md) | A wallet's confirmed outputs become ledger decisions: receipts, pairings, and the producer's own re-decision |
| [0028](0028-a-write-that-leaves-a-source-reports-its-own-refusal.md) | A failed write reports the shared storage message only when nothing was written; one that leaves a source stored reports its own refusal |
| [0029](0029-the-client-paces-the-walk.md) | The client paces the walk across relay windows: a rate-limit refusal is a pause for the relay's `retryAfterMs`, not a scan failure. ADR-0025 is neither amended nor superseded |
| [0030](0030-an-upstream-429-is-the-relays-own-rate-limit.md) | An upstream `429` is the relay's own rate limit, answered with a configured wait, never an endpoint cap. Answers the assumption ADR-0025 hands forward |
| [0031](0031-a-walk-that-has-not-proven-its-gap-offers-the-deeper-scan.md) | A walk that has not proven its 20-address gap offers the deeper scan, whichever address the limit landed on |
| [0032](0032-a-statement-import-runs-each-wallets-receipt-pass.md) | A statement import runs each wallet's receipt pass, sequentially and after the merge; ADR-0028 governs a wallet's failed pass |
| [0033](0033-lots-are-read-from-the-event-log.md) | Lots are read from the event log: FIFO draws, a written floor-and-residual rule, gross `sats` with the fee consumed, no-basis inbound lots and reported shortfalls |
| [0034](0034-a-stack-is-valued-from-the-log-in-minor-units.md) | A stack is valued from the log in exact floor minor units: the estimate is derived at read in the series' currency, the reference time is the head price point, and a log whose currencies differ is refused, never converted |
| [0035](0035-a-coinbase-export-imports-with-a-recorded-fee-inclusive-basis.md) | A Coinbase export imports with a recorded, fee-inclusive basis: a `Receive` follows ADR-0022, the export's currency is the first `BTC` row's non-blank `Price Currency`, `Total` rounds half-up away from zero, and its import runs the wallet receipt pass |
| [0036](0036-a-wallets-spend-is-one-ledger-outflow.md) | A wallet's spend is one ledger outflow: the scan stores an outpoint's spend and its transaction's fee on the row, one elected source per descriptor writes a wallet-scoped `pending` `selfTransferOut`, and a spend's change writes no receipt |
| [0037](0037-one-movement-may-be-many-events.md) | One movement may be many events: a transfer group is n outflows and m inflows, an excess is refused and a shortfall is accepted and reported as `feeResidualSats`, and whole-event groups are the only shape this change delivers |
| [0038](0038-a-wallets-history-is-read-to-its-last-page.md) | A wallet's history is read to its last page: the relay answers a page of `/address/{addr}/txs` paged by the last txid, the scan walks each used address to the empty page and stores every output it names, no page ceiling and no fourth boundary state exist, and the wallet row reports what the history found |
| [0039](0039-a-history-page-is-paged-by-the-chain-route.md) | A history page is paged by the chain route: a continuation is `/address/{addr}/txs/chain/{last seen}` and never `?after_txid=`, the cursor is the page's last confirmed txid, a page with no confirmed transaction ends the walk, and the loop guard stays as a fault detector |
| [0040](0040-a-wallets-spend-reports-the-sats-that-left-it.md) | A wallet's spend reports the sats that left it: `sats` is the spent rows minus the wallet's own outputs of the same transaction, a pure self-spend and a below-zero derivation keep the gross figure, an own output is never a receipt candidate for the net shape, and version 6 rewrites `sats` alone on every stored `wallet-spend` row that does not read `paired` |
| [0041](0041-the-breakdown-has-two-unknown-buckets.md) | The breakdown has two unknown buckets: `unknownBasis` carries every open lot with no recorded basis and `unknownSource` the lots no stored source claims, the rows are read at the head price point and sum to the headline sats, and a `pendingOutflow` warning links to Activity |
| [0042](0042-a-completed-search-marks-an-outflow-unpaired.md) | A completed search marks an outflow `unpaired`: every non-`manual` source other than the outflow's own has reached past the window, an exchange by its newest row, a wallet by stored address rows whose unused tails prove the gap on both chains, the completion stamp only times them, and a later narrower walk never downgrades them |
| [0043](0043-a-recorded-zero-is-a-figure-not-an-absent-amount.md) | A recorded zero is a figure, not an absent amount: `getFiatAmountMinor` returns `0` for an `amountMinor` of `0` and `null` only for a transfer and for a `null` amount, both renderers format the zero in the event's settlement currency, and the zero is unsigned. Supersedes ADR-0012's two `getFiatAmountMinor` sentences |
| [0044](0044-a-sync-failure-warns-once-per-source-and-links-to-sources.md) | A sync failure warns once per source and links to Sources: `syncError` is produced web-side in `derivePortfolioSnapshot` for every stored source in `status: "error"`, carrying its `id` and current `label`, `count: null`, and `/sources` as its target. Supersedes ADR-0041's aggregated-warning and no-`/sources` clauses as scoped to this kind |
| [0045](0045-a-row-with-no-bitcoin-in-it-is-skipped-not-unreadable.md) | A row with no bitcoin in it is skipped, not unreadable: `unrecognisedAsset` is the out-of-scope class, derived from one exhaustive map in the contract, the report carries its count as `outOfScope`, and the card names the class under a muted headline while the not-read class keeps the destructive one. ADR-0035's one-array sentence stands |
| [0046](0046-a-count-the-view-can-derive-is-not-stored.md) | A count the view can derive is not stored: `CsvImportReport` drops `outOfScope`, the card counts the out-of-scope class from the `unrecognisedRows` it renders, and ADR-0045's class, exhaustive map, predicate, muted headline and body-row partition stand. Supersedes ADR-0045's two count sentences only |
| [0047](0047-a-read-only-strike-key-may-be-kept-on-this-device.md) | A read-only Strike key may be kept on this device: opt-in only, plaintext in IndexedDB, read by source id and never by a list |
| [0048](0048-the-cases-that-hold-adr-0047-are-named-by-path.md) | The cases that hold ADR-0047 are named by path: twelve tracked test files replace a pointer into `.factory/`, each named with the numbered condition its cases would falsify, and the §2 exposure statements stay risks no test holds. Supersedes ADR-0047's §Consequences sentence naming `#150's criteria` |
| [0049](0049-an-account-is-one-wallet-source.md) | An account is one wallet source: `descriptorKeyMaterial` compares an account's chain code and public key, so intake refuses a second wallet source over a stored one, while ADR-0036's election stays the read path for a log already written |
| [0050](0050-a-movements-remainder-is-unplaced-and-a-fee-is-read-once.md) | A movement's remainder is unplaced and one transaction's fee is read once: `MovementReading` and `MovementSummary` carry `unplacedSats` and `unplacedBasisMinor` with `feeResidualSats` removed, one pure election reads the fee at a transaction's first outflow and the validity rule sums elected fees, and nothing is stored. Supersedes ADR-0027's candidate-rule operand, ADR-0033's `sats − feeSats` row, ADR-0036's fee-counted-twice clause, ADR-0037's residual naming and per-outflow fee operand, and ADR-0040's restatement of the candidate rule |
| [0051](0051-the-version-6-rewrite-reads-no-pairing-status.md) | The version-6 rewrite reads no pairing status: a stored `wallet-spend` outflow takes a derived figure that differs from its stored `sats` whatever its stored `pairingStatus`, the guard it carried was removed because no database is stored below version 6, and no version is taken. Supersedes ADR-0040's `paired`-row predicate, its #265 residue bullet and its #265 non-goal |
| [0052](0052-a-spend-whose-net-figure-could-not-be-derived-is-counted.md) | A spend whose net figure could not be derived is counted: the wallet pass reports `{txid, spentSats, ownSats}` per floor-shaped transaction, Home renders one `underivedSpend` warning counted in transactions and linking to `/activity` under a copy that names the relation only, nothing is stored, and the floor shape's candidacy stays ADR-0040's (#358). Supersedes ADR-0040's "#248 and #266" bound, its below-zero-is-not-reported sentences and its #266 ticket pointer, and ADR-0051's #266 residue bullet |
| [0053](0053-the-band-decides-a-floor-shaped-pair-and-the-outflow-names-its-residue.md) | The band decides a floor-shaped pair, and the outflow names its residue: ADR-0027's `toleranceSats` measured against `movedSatsOf` accepts an own output inside it and refuses one past it over identical rows, the floor shape's candidacy is not narrowed because `unpaired` is final, the detail sheet renders the entry's two sums and the row's own fee under a copy naming no story, and the line is absent — never an error, never a zero — when chain state is missing, pending or failed. Supersedes ADR-0040's floor-shape candidacy bullet by name and answers ADR-0052's two #358 pointers |
| [0054](0054-a-query-is-invalidated-when-the-store-it-reads-changed.md) | A query is invalidated when the store it reads changed: an opt-in key write invalidates `strikeKeys.all` alone, a landed statement import or wallet scan invalidates `ledger.all` and `sources.all`, a refusal keeps the key of every store it left changed on a boundary decided by whether it resolved a source, a write taken back inside the submission invalidates what an earlier invalidation announced and nothing when it announced nothing, and the seam asserts a `queryKey` and never a call count |
