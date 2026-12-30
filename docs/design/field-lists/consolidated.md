# Consolidated field list

#43's cross-screen view. The per-screen lists are authoritative for elements;
this file answers the questions #43 asks across them: which shapes and fields
survive, which are removal candidates, and which unknowns are handed to #30.

## Screens

| Screen | Field list | Screen issue | Status |
| --- | --- | --- | --- |
| Sources | [`sources.md`](sources.md) | #40 | complete |
| Settings | [`settings.md`](settings.md) | #41 | complete |
| Home | [`home.md`](home.md) | #42 | complete |
| Activity | [`activity.md`](activity.md) | #39 | complete |

## The provisional contract is already gone

The provisional contract was created in `a75c730` (#44) and deleted in
`08f5dc0` (#45); it is absent at HEAD. Its entity shapes now live in
`packages/core/src/contract/index.ts` as plain TypeScript, and
`apps/web/src/mocks` types against them through `@satbasis/core` and
`@satbasis/api` inferred types.

So #43's "every shape in the provisional contract is confirmed against the
handlers, and the survivors are handed to #30" is answered by the tables below, and the
removal is recorded here. No `apps/web` response type is hand-written.

## How to read the verdicts

- **rendered** — an element displays it; a survivor handed to #30.
- **domain** — no element renders it; a named epic or a landed decision consumes
  it, so it is retained until that consumer drops it.
- **remove** — no element renders it and neither a named epic nor a landed
  decision consumes it; a removal candidate.
- **unknown** — rendered or named, but its producer or semantics are unresolved.

## `LedgerEvent`

| Field | Where rendered | Verdict |
| --- | --- | --- |
| `id` | Activity keys, pair/unpair/classify mutations | rendered |
| `createdAt` | nothing | remove |
| `updatedAt` | nothing | remove, unless the sync metadata decision keeps it |
| `type` | Activity type cell, filter, detail title | rendered |
| `occurredAt` | Activity date, detail date | rendered |
| `settlementCurrency` | Activity amount formatting | rendered |
| `amountMinor` | Activity amount via `getFiatAmountMinor` | rendered |
| `sats` | Activity BTC cell, detail BTC | rendered |
| `feeSats` | Activity detail fee | rendered |
| `description` | Activity description | rendered |
| `note` | Activity detail note; local-owned (ADR-0014), written by the detail sheet's edit affordance (**#329**) | rendered |
| `sourceId` | the lot's source, and the breakdown groups the lots by it | domain (ADR-0041) |
| `sourceLabel` | Activity source cell | rendered |
| `counterparty` | Activity detail; local-owned (ADR-0014), written by the same edit (**#329**); the `"Strike"` in the demo fixtures is demo data (ADR-0017) | rendered |
| `externalId` | Activity detail reference | rendered |
| `txid` | nothing | domain (#33 pairing) |
| `pairedEventId` | Activity movement derivation (fold and counterpart), `Unlink` | rendered |
| `classification` | Activity detail, classify panel | rendered |
| `basisProvenance` | Activity detail | rendered |
| `pairingStatus` | Activity status badge (`Activity.paired`, `Activity.pending`, `Activity.unpaired`, `Activity.dismissed`, `Activity.disposed`) | rendered (ADR-0007, ADR-0089, ADR-0091) |

The union (ADR-0005, ADR-0011) means each variant carries a subset of the above.
ADR-0012 settles which fields each variant carries, and the Activity detail
sheet narrows per variant instead of reading a flat record for every event: the
amount only where the variant has one, the classification only on an
`acquisition` or `unknownBasisAcquisition`, the basis provenance only where it
is carried, and the pairing and grouping panels only on a transfer. The base
still supplies the rows every variant has — date, description, note,
counterparty, reference, source and fee
([`activity.md`](activity.md) §"The union decision, as this screen resolved it").

## `Source` and `Wallet`

| Field | Where rendered | Verdict |
| --- | --- | --- |
| `Source.id` | row keys, remove flow | rendered |
| `Source.kind` | type column | rendered |
| `Source.label` | label column | rendered |
| `Source.status` | status badge | rendered |
| `Source.lastSyncedAt` | last synced column | rendered |
| `Source.lastError` | last error | rendered as a translated failure code (#184) |
| `Source.createdAt`, `.updatedAt` | nothing | remove |
| `Wallet.descriptor` | never rendered; read back through `listWalletDescriptors` by the encrypted backup export (ADR-0020), the intake guard, which refuses a second source over a stored account (ADR-0049), ADR-0036's election, which groups the sources that share one descriptor, and the receipts pass, run by both the wallet scan and a statement import, which supplies them to that election; and through `readWalletDescriptor` by the wallet scan, which derives the address chains on the device (ADR-0026) | domain |
| `Wallet.scriptType` | nothing | domain (read by the wallet scan/sync/extension to select the account type; admits `p2wpkh`, `p2sh-p2wpkh`, `p2pkh` and `p2tr`; carried by the backup at format version 7; ADR-0026, ADR-0143, ADR-0144) |
| `Wallet.scan` | scan progress | rendered |
| `ChainScan.gapLimit`, `usedAddresses`, `boundaryState` | progress and the boundary state | rendered |
| `ChainScan.scannedAddresses` | progress | rendered |
| `WalletScan.status`, `.utxoCount`, `.chains` | progress | rendered |
| `DescriptorValidation` valid branch | nothing | remove |

## Portfolio and price

| Field | Where rendered | Verdict |
| --- | --- | --- |
| `PortfolioSnapshot.currency` | nothing (the preference prop is used) | remove |
| `PortfolioSnapshot.sats` | holdings | rendered |
| `PortfolioSnapshot.costBasisMinor` | cost basis and gain | rendered |
| `PortfolioSnapshot.points` | total value, gain, change, chart | rendered |
| `PortfolioSnapshot.breakdown` | breakdown | rendered |
| `PortfolioSnapshot.warnings` | warnings | rendered |
| `PortfolioValuePoint.timestamp`, `.valueMinor` | chart and change endpoints | rendered |
| `PortfolioSourceBreakdown.sourceId` | the row's identity and the removed-source label; never shown | domain (ADR-0041) |
| `PortfolioSourceBreakdown.label`, `.kind` | breakdown row | rendered |
| `PortfolioSourceBreakdown.sats`, `.valueMinor` | breakdown row | rendered |
| `PortfolioWarning.id` | React key only | remove |
| `PortfolioWarning.kind` | text and link target | rendered |
| `PortfolioWarning.label`, `.count` | warning text | rendered |
| `PortfolioWarning.sourceId` | nothing; the lot and `backupAge` warnings write it `null`, a `syncError` warning writes its source's `id` | domain (ADR-0041, ADR-0044) |
| `PriceSeries.currency` | nothing | remove |
| `PriceSeries.points` (`timestamp`, `price`) | spot value, change, chart | rendered |
| `CursorPagination.nextCursor`, `.hasNextPage` | pagination | rendered |
| `CursorPagination.prevCursor` | Activity Previous, through `hasPreviousPage` | rendered (ADR-0018) |

## Strike deposits

`StrikeCsvDeposit` rows are read by the reconciliation dialog's deposit join
against the host entries the last check recorded (ADR-0085).

| Field | Where rendered | Verdict |
| --- | --- | --- |
| `StrikeCsvDeposit.transactionId` | the join to the record's host entry `id`, and the line's React key | domain |
| `StrikeCsvDeposit.amountMinor`, `.settlementCurrency` | the deposit line's stored figure and stored currency, when the host entry matched a stored row | rendered (ADR-0085) |

## Shapes with no rendering element

No element renders any row below, so each is a removal candidate. The named
epic column says whether a consumer exists yet. The import report shapes are
included for contrast: they *are* rendered, on Sources.

| Shape | Named epic | Status |
| --- | --- | --- |
| `CsvImportReport`, `CsvImportUnrecognisedRow`, `CsvImportRowReason` | #30, Sources screen | rendered on Sources, not a candidate |
| `Address` | #33 derivation | not in the contract yet |
| `Utxo` | #33 reconciliation | not in the contract yet |
| Sync metadata `deviceId`, `isDeleted`, conflict key | #30 pending skeleton | not in the contract yet |

## Removal candidates (aggregated)

Every field below has no rendering element, so every one is either retained by
the consumer named below or a removal candidate. The retained groups are kept
only for their consumer and are removed if it drops them.

Retained by a named epic:

- `LedgerEvent.txid` — #33 pairing.

Retained by a landed decision:

- `LedgerEvent.sourceId` — ADR-0041 groups the open lots by it.
- `PortfolioSourceBreakdown.sourceId` — ADR-0041 keys the row and decides the
  removed-source qualification.
- `PortfolioWarning.sourceId` — ADR-0041 keeps it, and ADR-0044 writes it with
  the failing source's `id` on the per-source `syncError` rows, the link chosen
  by `kind` through `WARNING_TARGETS`; nothing removes it.
- `Wallet.descriptor` — never rendered; read back through
  `listWalletDescriptors` by the encrypted backup export (ADR-0020), the
  intake guard, which refuses a second source over a stored account (ADR-0049),
  ADR-0036's election, which groups the sources that share one descriptor, and
  the receipts pass, run by both the wallet scan and a statement import, which
  supplies them to that election; and through `readWalletDescriptor` by the
  wallet scan, which derives the address chains on the device (ADR-0026)
- `Wallet.scriptType` — never rendered; read back by the wallet scan, sync and
  extension to select the account type (admitting `p2wpkh`, `p2sh-p2wpkh`,
  `p2pkh` and `p2tr`), and carried in the backup at format version 7 (ADR-0026,
  ADR-0143, ADR-0144).

Unclaimed:

- `LedgerEvent.createdAt`, `LedgerEvent.updatedAt`
- `Source.createdAt`, `Source.updatedAt`
- `DescriptorValidation` valid branch
- `PortfolioSnapshot.currency`
- `PriceSeries.currency`
- `PortfolioWarning.id`

Not in the contract yet, listed for #30 when it defines them:

- `Address` fields — #33.
- `Utxo` fields — #33.
- Sync metadata `deviceId`, `isDeleted` and the `(updatedAt, deviceId)` conflict
  key — #30.

The listing does not mean delete on sight. `createdAt`/`updatedAt` and the
conflict metadata are entangled with #30's multi-device decision, and
`PortfolioSnapshot.currency` and `PriceSeries.currency` are load-bearing: they
are what the card renders, in the display currency (ADR-0107 supersedes
ADR-0087's display rule; its writer stamping stands).

## Unknowns handed to #30

1. **Variant fields.** Resolved by
   [ADR-0012](../adr/0012-ledger-event-variant-fields.md): which fields belong to
   each of the five variants is settled, and the detail sheet branches per
   variant while the base supplies the rows every variant has.
2. **`pairingStatus`.** Resolved in #165: the Activity status badge reads the
   event's `pairingStatus` over `PAIRING_STATUSES` — ADR-0007's three states,
   ADR-0089's `dismissed` and ADR-0091's `disposed` — not the
   `pairedEventId === null` test. That test still decides pairing candidacy and
   the `Unlink` offer, where it asks for a *recorded* counterpart — a group
   member is `paired` and records none.
3. **`txid` vs `vout`.** A transaction has multiple outputs; pairing by `txid`
   alone may not identify a counterparty. #33 must confirm.
4. **`note` and `counterparty` are kept, and their producer is the Activity
   detail sheet's edit affordance (#329).** Both are local-owned (ADR-0014), so a
   re-import and a wallet re-decision leave them alone, and the edit writes them
   through the local repository.
5. **`sourceId` vs `sourceLabel` on the event.** Only the label is rendered, but
   the id is the real key. Pick one or define both.
6. **Sync metadata.** `createdAt`, `updatedAt`, `deviceId`, `isDeleted` and the
   `(updatedAt, deviceId)` conflict key have no screen and no decided consumer.
   #30 must ratify or remove them.
7. **Two fiat value scales.** Resolved by ADR-0034's one money rule: a
   `PriceSeries` carries a float in major units, quantised once at the series'
   edge to an integer minor-unit rate, and `PortfolioValuePoint.valueMinor` is
   floored in `BigInt`. A price is read in major units and a value in minor
   units, so the two scales are the rule and not a standing ambiguity.
   [ADR-0107](../adr/0107-home-is-valued-in-the-display-currency.md) decides the
   currency: Home is valued in the display preference, each recorded basis
   converted once at its acquisition-date rate, and a mixed log is no longer
   refused for display (superseding ADR-0087's display rule, whose writer
   stamping stands).
8. **`points.at(-1)` is treated as "now".** Resolved by ADR-0034's reference
   time: the right edge of every window is the head — the last usable price
   point — and never the caller's clock, and `referenceTime` reports the head's
   `timestamp` with `ageMs = max(0, now − head)`, so a lagging series reads as
   lagging. `DerivedPortfolioSnapshot` carries that pair as `reference`, and
   Home renders one freshness line from it naming the head's time and its age
   (**#285**).
9. **`PortfolioWarning` has producers.** Resolved in #230: `unknownBasis` and
   `pendingOutflow` are produced by the snapshot's `composePortfolio` from the
   open lots and `backupAge` by Home from the preferences store (#100).
   `syncError` left `PORTFOLIO_WARNING_KINDS` with ADR-0041 and returned with its
   producer in #271: `derivePortfolioSnapshot` appends one row per stored source
   in `status: "error"`, linking to `/sources` (ADR-0044).
10. **`Source.lastError` was free prose.** Resolved in #184: it is one of
    `SCAN_FAILURE_CODES` — the relay's ten refusal codes, `CHAIN_UPSTREAM_UNREACHABLE`
    among them (ADR-0058), plus
    `CHAIN_RELAY_UNREACHABLE`, `CHAIN_QUERY_FAILED` and
    `CHAIN_STATE_WRITE_FAILED` — and the screen translates each code, falling
    back to the stored string for a legacy row.
11. **`prevCursor` and `direction` are used.** `useLedgerEvents` derives Previous
    from `pagination.prevCursor` and sends `direction: "backward"` to go back, so
    both stay in ADR-0018's envelope and query, and the store produces
    `prevCursor`.
12. **`order` is the feed's own query parameter, not a §4.3 conflict.**
    `CONTRIBUTING.md` §4.3 enumerates `cursor`, `limit`, `direction` and the
    envelope; like `type`, `order` sits outside that list and never replaces
    `direction`. Neither the standard nor the query changes.
13. **`Address` and `Utxo` are not in the contract.** #30 requires them; no
    screen consumes them yet.

## Resolved in #30

[ADR-0012](../adr/0012-ledger-event-variant-fields.md) decides unknown 1 (variant
fields) — including the detail sheet's per-variant narrowing — 2
(`pairingStatus`), 5 (`sourceId` and `sourceLabel` both stay), 6 (sync metadata)
and 13 (`Address` and `Utxo`).
[ADR-0034](../adr/0034-a-stack-is-valued-from-the-log-in-minor-units.md) closes the
portfolio and price unknowns — 7 (one money rule) and 8 (the reference time) —
with **#285** rendering the freshness line the snapshot's `reference` carries,
and [ADR-0107](../adr/0107-home-is-valued-in-the-display-currency.md)
the currency: Home is valued in the display preference, with recorded bases
converted at acquisition-date rates and a lot with no usable rate falling into
unknown coverage. `txid` vs
`vout` (3) stays with transfer pairing, the only consumer the `txid` row is
retained for; the `note`/`counterparty` producers (4) ship with the detail
sheet's edit affordance (**#329**); and the envelope unknowns (11, 12) are
answered — `prevCursor` and `direction` are what Previous and the backward page
read (ADR-0018), and `order` and `type` are the feed's own query parameters,
outside §4.3's enumerated list. #230 resolves unknown 9, #165 implements 2, and
5's `sourceId` now groups the breakdown (ADR-0041), which also keeps
`PortfolioWarning.sourceId` (see "Removal candidates" below).
