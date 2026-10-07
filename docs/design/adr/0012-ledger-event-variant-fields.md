# ADR-0012: LedgerEvent variant fields and sync metadata

- Status: Accepted
- Date: 2026-10-07
- Issues: #30, #43

## Context

ADR-0005 fixes `LedgerEvent` as a Zod discriminated union in `packages/core`,
and ADR-0011 fixes the set of five variants but defers each variant's fields
until the consolidated field list (#43) confirms them. That list landed with
PR #79 and left the per-variant field set as its first open question (#30): the
Activity detail sheet reads `classification`, `basisProvenance` and
`amountMinor` off every event, which a strict union makes illegal.

The same list names `createdAt`, `updatedAt`, `deviceId`, `isDeleted` and the
`(updatedAt, deviceId)` conflict key as unclaimed removal candidates, and notes
that `Address` and `Utxo` have no representation in the contract at all.

## Decision

`ledgerEventBaseSchema` carries the fields every variant shares:

`id`, `occurredAt`, `updatedAt`, `settlementCurrency`, `sats`, `feeSats`,
`description`, `note`, `sourceId`, `sourceLabel`, `counterparty`, `externalId`
and `txid`.

Each variant adds only what is valid for it:

- `acquisition`: `amountMinor` (required), `basisProvenance`, `classification`.
- `disposal`: `amountMinor` (required), `basisProvenance`.
- `selfTransferOut` / `selfTransferIn`: `pairingStatus`, `pairedEventId`.
- `unknownBasisAcquisition`: `amountMinor` (nullable until valued),
  `basisProvenance`, `classification`.

`classification` is absent from transfers and disposals, so a
`selfTransferOut` with a classification (ADR-0005) is now unrepresentable.
`amountMinor` is absent from transfers, so the Activity screen no longer uses a
zero amount to recognise a transfer. `getFiatAmountMinor` keeps its
`amountMinor === 0` guard for a zero-valued acquisition or receipt; whether a
genuine zero is displayed as zero or as "no amount" is still #32's open
question. `basisProvenance` is absent from transfers, as ADR-0007 requires: a
send establishes no basis.

On the unclaimed fields:

- `createdAt` is removed from `LedgerEvent`; no screen or epic reads it.
- `updatedAt` is retained as the local last-modified stamp that pairing and
  classification write. #31 persistence owns whether it survives.
- `deviceId`, `isDeleted` and the `(updatedAt, deviceId)` conflict key are not
  introduced. No screen, epic or design names multi-device sync, and a conflict
  key with no second device is dead weight.
- `txid` stays on the base. #33's txid-vs-vout question may still narrow it, but
  both an on-chain receipt and an exchange purchase can carry a hash, so it is
  not transfer-only.
- `sourceId` and `sourceLabel` are both retained: the id is the reference to
  `Source`, the label is the denormalized display value.
- `note` and `counterparty` are retained pending a producer (#39).

`Address` and `Utxo` are added as core Zod schemas: `Address` carries `walletId`,
`chain` (0 or 1), `index`, `address`, `derivationPath` and `used`; `Utxo`
carries `addressId`, `txid`, `vout`, `valueSats`, `blockHeight` and
`linkedEventId`.

## Consequences

- The Activity detail sheet and table narrow per variant instead of reading a
  flat record.
- `apps/api` composes its `LedgerEventResponse` from the core schema (ADR-0006);
  it no longer hand-mirrors the shape.
- Fixtures and the CSV test expectations no longer carry `createdAt`,
  `amountMinor` on a send, or `basisProvenance: "unknown"` on a send.
- The `withdrawal` and `fee` fixtures and translation keys are removed
  (ADR-0010), and the API/demo ledger drops from 32 events to 30.
- The remaining unknowns in `consolidated.md` (the two fiat scales,
  `prevCursor`/`direction`, `PortfolioWarning` producers, `Source.lastError` as
  prose) are still open and deferred to the schema-ownership and later epics.
