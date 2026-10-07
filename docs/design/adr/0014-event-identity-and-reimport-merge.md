# ADR-0014: An external id identifies an event; a re-import merges by field ownership

- Status: Accepted
- Date: 2026-10-07
- Issues: #30

## Context

#30 defines `id = hash(sourceKind, externalId)` and asks for a documented
fallback for sources without an external id, including how two genuinely
identical rows stay distinct. It also asks re-import to merge field-wise
(newer non-null wins) so a status change enriches the existing event rather than
duplicating it. The two requirements interact.

`docs/design/strike-csv.md` establishes `Transaction ID` as a stable UUID and
"the dedup key", and `parseStrikeCsv` already rejects a row without one
(`missingTransactionId`). The only source that produces events today is the
Strike CSV, so every real event already has an external id. A wallet UTXO has
`txid:vout`; a manual event can be assigned an id at creation.

The merge rule as written is unsafe against a stored event the user has touched.
Re-importing a statement builds a `selfTransferOut` with
`pairingStatus: "pending"`, `pairedEventId: null`. Under "newer non-null wins":

| field | incoming | wins? | result |
| --- | --- | --- | --- |
| `updatedAt` | a fresh import stamp | yes, "newer" | overwritten |
| `pairingStatus` | `"pending"` | yes, non-null | overwritten |
| `pairedEventId` | `null` | no, null loses | preserved |

The result is `pairingStatus: "pending"` beside a preserved `pairedEventId` — a
state the union does not describe — and it silently re-decides a pairing, which
ADR-0007 forbids. The comparison cannot arbitrate anyway: the parser stamps every
row in a batch with the same `updatedAt`, so the incoming side is always "newer".

## Decision

**An external id is required.** `makeLedgerEventId(sourceKind, externalId)` is
unchanged. A source must supply a stable id, and the parser rejects a row without
one. No content-hash or positional fallback is introduced: any key that makes two
otherwise-identical rows distinct is positional, and a positional key changes
when a row is inserted above it, producing the duplicate or the data loss #30
names. A source without a stable external id is unsupported until a real one
appears.

**A re-import merges by field ownership, not by recency.** Each `LedgerEvent`
field is source-owned or local-owned:

- Source-owned, overwritten by the incoming event when it carries a value:
  `occurredAt`, `settlementCurrency`, `sats`, `feeSats`, `description`,
  `externalId`, `txid`, `amountMinor`.
- Local-owned, never read from the incoming event: `type`, `classification`,
  `basisProvenance`, `note`, `counterparty`, `pairingStatus`, `pairedEventId`,
  `updatedAt`.

The rule is: the source owns the facts, the user and the engine own the
interpretation.

**A no-op merge is a duplicate.** If no source-owned field differs, the stored
event is returned unchanged, `updatedAt` included. A new id is imported, an id
whose source-owned fields changed is updated, and an id with no change is
duplicated. `skipped` stays the parser's non-completed rows.

`parseStrikeCsv` keeps reporting only `imported`, `skipped` and `unrecognised`.
Because it has no store it cannot know whether a row exists, so `updated` and
`duplicated` are produced by a pure merge over the parsed rows and the stored
events.

## Consequences

- A re-import cannot re-decide a pairing or overwrite a user's classification,
  note or counterparty.
- `updatedAt` moves only when the source changes something, so `updated` is a
  meaningful count and a re-import is idempotent.
- `CsvImportReport.updated` and `.duplicated` are computed by the merge, not by
  the parser.
- #30's acceptance criterion is restated as "two rows with distinct external ids
  and otherwise identical content stay two events"; the earlier "two identical
  distinct fills" wording presumed the content-hash fallback that is not built.
