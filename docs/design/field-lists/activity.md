# Field list — Activity

Per-screen field list for `apps/web/src/app/(app)/activity`, required by #39 and
consumed by #43 ("Consolidate the API contract and field list").

Value sources use #34's vocabulary: **event log**, **derived**, **fetched**,
**cached**, **user input**. Fixed text is **static copy**.

## Scope of this pass

#39 builds the screen against MSW handlers. The events come from one paginated
endpoint; pairing, unpairing and classification are mutations. The screen also
builds a **movement** view: a paired `selfTransferIn` is folded into its
`selfTransferOut` so a transfer renders as one row.

## URL state

| Element | Value | Source |
| --- | --- | --- |
| Type filter | `type` URL parameter, absent means all | user input |
| Sort order | `order` URL parameter (`asc`/`desc`), default `desc` | user input |
| Page | local component state, reset when the filter changes | internal |

## Screen

| Element | Value | Source |
| --- | --- | --- |
| Page title | `Shell.nav.activity` | static copy |
| Loading state | table skeleton | static copy |
| Error message | `Activity.error`, or `Activity.offline` when offline | static copy + derived (`navigator.onLine`) |
| Retry button | `Activity.retry` | static copy |
| Empty state | `Activity.empty` | static copy |
| Filter: aria label | `Activity.filter.label` | static copy |
| Filter: options | `all` + `LEDGER_EVENT_TYPES` | static list (`packages/core`) |
| Filter: option labels | `Activity.filter.all`, `Activity.types.*` | static copy |

### Table

| Element | Value | Source |
| --- | --- | --- |
| Column headers | `Activity.columns.date`, `.type`, `.amount`, `.btc`, `.description`, `.source` | static copy |
| Date cell | movement event's `occurredAt`, formatted `Mon D` | fetched |
| Date sort button | toggles `order`; label `Activity.sort.toggle` | user input |
| Type cell | event `type` translated `Activity.types.*` | fetched |
| Paired badge | `movement.paired` (`pairedEventId !== null`) | derived |
| Unpaired badge | `isUnpairedTransfer(event)` (`selfTransfer*` and `pairedEventId === null`) | derived |
| Amount cell | `getFiatAmountMinor(event)`, formatted signed fiat; `Activity.noAmount` when null | derived |
| BTC cell | `formatSignedBtc(event.sats, isIncoming(event))` | fetched + derived |
| Description cell | event `description`, else counterpart `description`, else `Activity.notProvided` | fetched |
| Source cell | event `sourceLabel`; for a pair, `Activity.pairedSource` with both labels; `Activity.notProvided` when null | fetched + derived |
| Row open button | selects the event id | internal |

### Movement construction (`_lib/activity.ts`)

| Element | Value | Source |
| --- | --- | --- |
| Rows | events filtered so a paired `selfTransferIn` is hidden, then mapped to a movement | derived |
| Row key | event `id` | derived |
| Counterpart | the event whose id is this event's `pairedEventId`, or null | derived |
| Pair candidates | events of the opposite transfer type with `pairedEventId === null` | derived |

### Pagination

| Element | Value | Source |
| --- | --- | --- |
| Previous button | enabled when `pageIndex > 0` (local), never from `prevCursor` | internal |
| Next button | enabled when response `pagination.hasNextPage`; advances to `pagination.nextCursor` | fetched |
| Page label | `Activity.pagination.page` with `pageIndex + 1` | internal |
| Previous/next labels | `Activity.pagination.previous`, `.next` | static copy |

### Event detail sheet

| Element | Value | Source |
| --- | --- | --- |
| Sheet title | event `type` translated | fetched |
| Amount | `fiatMinor` absolute, formatted; hidden when null | derived |
| BTC | `formatSignedBtc(event.sats, isIncoming(event))` | fetched + derived |
| Date | `occurredAt`, formatted long with time | fetched |
| Description | event `description`, else `Activity.notProvided` | fetched |
| Note | event `note`, else `Activity.notProvided` | fetched |
| Counterparty | event `counterparty`, else `Activity.notProvided` | fetched |
| Reference | event `externalId`, else `Activity.notProvided` | fetched |
| Source | event `sourceLabel`, else `Activity.notProvided` | fetched |
| Fee | event `feeSats`, formatted sats; else `Activity.notProvided` | fetched |
| Classification | event `classification` translated, else `Activity.notProvided` | fetched |
| Basis provenance | event `basisProvenance` translated | fetched |
| Close control | `Activity.close` | static copy |

### Pairing panel (shown for an unpaired transfer with candidates)

| Element | Value | Source |
| --- | --- | --- |
| Title | `Activity.link.title` | static copy |
| Candidate select | candidates rendered as `date · sourceLabel · signed BTC` | derived |
| Candidate placeholder / aria label | `Activity.link.placeholder`, `.select` | static copy |
| Confirm button | `Activity.link.confirm`; disabled until a candidate is chosen or while pending | static copy + internal |
| Effect | writes the reciprocal `pairedEventId` and `pairingStatus: "paired"` to the local ledger through `pairStoredLedgerEvents` | user input |

### Classification panel (shown only for `unknownBasisAcquisition`)

| Element | Value | Source |
| --- | --- | --- |
| Title | `Activity.classify.title` | static copy |
| Reason select | `RECEIPT_CLASSIFICATIONS`; label `Activity.classify.reasonLabel`, placeholder `.reasonPlaceholder` | user input |
| Basis input | decimal string, converted with `toMinorUnits(value, 2)`; label `.basisLabel`, placeholder `.basisPlaceholder` | user input |
| Confirm button | `Activity.classify.confirm`; disabled until reason and a finite non-negative basis are entered | static copy + derived |
| Effect | writes `classification` and the basis as `amountMinor` to the local ledger through `classifyStoredLedgerEvent` | user input |

### Unlink

| Element | Value | Source |
| --- | --- | --- |
| Button | `Activity.unlink`, shown when `pairedEventId !== null` | derived |
| Effect | clears the reciprocal link in the local ledger through `unpairStoredLedgerEvents` | user input |

## Contract additions this screen forced

| Addition | Why | Confidence |
| --- | --- | --- |
| `GET /ledger/events` query (`cursor`, `limit`, `direction`, `order`, `type`) and `CursorPaginatedResponse<LedgerEvent>` response | The feed is cursor-paginated per §4.3 and filterable by type. `order` is a deliberate addition beyond §4.3 so the date column can sort. | Pagination envelope is **§4.3 fact**. `order` is a design decision. `direction` is **never sent by the client** — see unknowns. |
| `POST /ledger/events/:id/pair` with `PairLedgerEventRequestBody` | Manual pairing must be overridable (#30), and a persisted link stops a later import re-pairing a corrected movement. | Design decision. |
| `DELETE /ledger/events/:id/pair` | Unpairing is the other half of an overridable link. | Design decision. |
| `PATCH /ledger/events/:id/classification` with `ClassifyLedgerEventRequestBody` | An unknown-basis acquisition needs a user-supplied reason and basis (#30, #39). | Design decision. |
| `LedgerEvent.pairedEventId`, `.classification`, `.basisProvenance`, `.counterparty`, `.note`, `.feeSats`, `.externalId` | Every detail row and the pairing/classification panels read one or more of these. | Field presence is #30; whether each belongs on **every** variant is the open question below. |

Since #93 the screen writes pairing, unpairing and classification to the
local store through the core repository port, not to the three mutation
endpoints above. Those rows record what the screen forced while it ran
against MSW; the routes are removed with the rest of the temporary ledger
API in T4. The Activity field list below is the current specification for
the screen.

## Conflict with the union decision (ADR-0005, ADR-0011)

The detail sheet renders `note`, `counterparty`, `feeSats`, `classification` and
`basisProvenance` for **every** event, and the table calls `isTransfer`,
`isIncoming` and `getFiatAmountMinor` on every event. Under a discriminated
union those fields exist only on some variants. Either:

- the detail sheet branches per variant (likely), or
- the fields stay on a shared "base" present in all variants.

This screen is where the flat-to-union rewrite will be felt most, and it should
drive #30's variant field sets.

## Unknowns

- **`pairedEventId === null` cannot distinguish "not searched" from "searched,
  no match".** The unpaired badge and the pairing panel both fire on `null`.
  ADR-0007 adds `pairingStatus`; this screen must adopt it and show `pending`
  differently from `unpaired`.
- **Pairing candidates are unfiltered.** `getPairCandidates` offers every
  unpaired opposite transfer. #30 requires an amount tolerance net of fees and a
  time window; the heuristic is not implemented.
- **`prevCursor` is ignored.** The hook derives "previous" from a local page
  index, not from `pagination.prevCursor`. Either wire it or remove it from the
  envelope.
- **`direction` is never sent.** The query schema has it; the client always
  paginates forward with `order`. Remove it or use it.
- **`note` is rendered but never written.** No screen creates a note. It is a
  removal candidate until an edit affordance exists, and #30 says Activity needs
  it.
- **`counterparty` is rendered but never populated.** Neither the parser nor the
  mocks set it. #30 introduces it for the Activity view; nothing produces it.
- **`getFiatAmountMinor` returns null when `amountMinor === 0`.** That is how a
  `selfTransferOut` shows "no amount", but it also hides a genuine zero. #32
  should confirm a transfer has no fiat amount rather than zero.
- **Only the date column sorts.** The filter is type-only; no date range, no
  source filter.
- **`order` is outside §4.3.** The standard envelope has `direction` for this;
  the screen added a domain-specific `order`. Reconcile the two before #30
  freezes the query.

## Removal candidates — fields no element renders

- `LedgerEvent.createdAt`, `LedgerEvent.updatedAt` (`SyncMetadata`) — not
  rendered here or on Sources.
- `LedgerEvent.sourceId` — the source column uses `sourceLabel`.
- `CursorPaginatedResponse.pagination.prevCursor` — the hook ignores it.
- `LedgerEventsQuery.direction` — never sent by the client.
- `activityMutations` are covered by their local-ledger writes; no other field is unread.
