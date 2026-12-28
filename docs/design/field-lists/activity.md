# Field list — Activity

Per-screen field list for `apps/web/src/app/(app)/activity`, required by #39 and
consumed by #43 ("Consolidate the API contract and field list").

Value sources use #34's vocabulary: **event log**, **derived**, **fetched**,
**cached**, **user input**. Fixed text is **static copy**.

## Scope of this pass

#39 builds the screen against MSW handlers. The events come from one paginated
endpoint; pairing, unpairing and classification are mutations, and so are the
per-entry delete, the reassignment to another stored account (ADR-0057) and the
entry's note and counterparty edit. The screen also builds a **movement** view:
a paired `selfTransferIn` is folded into its `selfTransferOut` so a transfer
renders as one row, and a transfer that belongs to a **transfer group**
(ADR-0037) is shown with its group and its member inflows are folded away.

## URL state

| Element | Value | Source |
| --- | --- | --- |
| Basis filter | `basis` URL parameter (`noRecordedBasis`), omitted means off. Selecting it writes `noRecordedBasis`; clearing it removes the parameter. An unrecognised value reads as off on its own, leaving `type`/`sourceId`/`from`/`to`/`order`/`page` untouched, and the URL is not rewritten on read. Changing the selection removes `page`, so the filtered set starts at its first page (ADR-0108) | user input |
| Ids selection | repeated `ids` URL parameters (`?ids=<a>&ids=<b>`), absent means no ids selection. There is no Activity control for it and no setter: the Home breakdown subline link (#633) writes it, and the back button removes it. An absent value, or values that are all empty strings, reads as no ids selection on its own, leaving `basis`/`type`/`sourceId`/`from`/`to`/`order`/`page` untouched, and the URL is not rewritten on read. Changing any sibling selection removes `page` exactly as the basis change does, and the `ids` parameters survive sibling changes. The landing is the filtered list only: no entry's detail sheet auto-opens on arrival | user input (link) |
| Type filter | `type` URL parameter, absent means all | user input |
| Source filter | `sourceId` URL parameter, absent means all sources and the parameter is omitted. Selecting an account writes its id; selecting all sources removes it. A value naming no stored account falls back to all sources on its own, leaving `type`/`order`/`page` untouched | user input |
| From date | `from` URL parameter (`YYYY-MM-DD`), omitted when unset or cleared. Choosing a date writes it and clearing removes it, leaving sibling parameters untouched. An unparseable value or a date that does not exist on the calendar is ignored on its own side (unbounded below), leaving the `to` bound and every other parameter untouched, and the URL is not rewritten on read. A valid date converts at read to its local midnight, inclusive, as the query's `from` bound | user input |
| To date | `to` URL parameter (`YYYY-MM-DD`), omitted when unset or cleared. Choosing a date writes it and clearing removes it, leaving sibling parameters untouched. An unparseable value or a date that does not exist on the calendar is ignored on its own side (unbounded above), leaving the `from` bound and every other parameter untouched, and the URL is not rewritten on read. A valid date converts at read to the following local midnight, exclusive, as the query's `to` bound, so the chosen day is included whole in the table's local calendar. An inverted range (from-date after to-date) matches nothing and shows the empty state | user input |
| Sort order | `order` URL parameter (`asc`/`desc`), default `desc` | user input |
| Page | `page` URL parameter (1-based); absent or `1` is the first page and the parameter is omitted. A value that is not a positive integer falls back to page 1 on its own, leaving `type`/`order` untouched. Changing the type filter, changing the source filter, changing either date, changing the basis selection or toggling the order removes the parameter, so the new filtered set starts at its first page (ADR-0108) | user input |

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
| Source filter: aria label | `Activity.filter.sourceLabel` | static copy |
| Source filter: options | `all` + one option per stored source, beside the type filter in the same filters bar | derived (`sources` store) |
| Source filter: option labels | `Activity.filter.allSources`, each stored source's current `Source.label`; no option exists for a null or removed `sourceId` | static copy + derived |
| Date filters: controls | native date inputs in the same filters bar beside the type and Source filters, seeded from the validated `from`/`to` URL strings; clearing an input removes its parameter | user input |
| Date filters: aria labels | `Activity.filter.fromLabel`, `Activity.filter.toLabel` | static copy |
| Basis filter: control | `Activity.filter.noRecordedBasis` ("No recorded basis"), in the same filters bar beside the type, source and date filters; the selected state is readable from the control itself (`aria-pressed`) | static copy + user input |
| Filters disclosure: toggle | Below `sm` (640px) only: a toggle button (`Activity.filter.toggle`, `aria-expanded`/`aria-controls` naming the panel holding the five controls), collapsed on arrival so the table comes first. `aria-expanded` is `false` on arrival, `true` while open and `false` again once it collapses. At and above `sm` there is no toggle and the bar is exactly as before. The open state is local component state, remembered across the `sm` crossing, and activating the toggle writes no URL parameter | static copy + internal |
| Filters disclosure: active count | The toggle visibly shows, and accessibly speaks in its name (`Activity.filter.activeCount`), how many of the five visible controls are active, only when that count is greater than zero; with none active no figure is shown and its name claims no count. One per set validated value: `type` and `basis` after their parsers (an unrecognised value reads as off), `from`/`to` after calendar validation (unparseable or nonexistent reads as null on its own side), and `sourceId` after the stored-source fallback (a value naming no stored account reads as all sources once the stored sources have settled). `ids`, `order` and `page` are not among the five visible controls and never count | derived |
| Filters disclosure: expanded panel | Below `sm`, expanding the toggle shows the same five controls stacked full-width in one column, each at least 44px tall; at and above `sm` the panel is always shown as the wrapping bar regardless of the local open state. The controls keep writing their URL parameters immediately from inside the panel, including removing `page` (see §URL state); §URL state gains no open-state parameter | user input |

### Table

| Element | Value | Source |
| --- | --- | --- |
| Column headers | `Activity.columns.date`, `.type`, `.amount`, `.btc`, `.description`, `.source` | static copy |
| Date cell | movement event's `occurredAt`, formatted `Mon D` | fetched |
| Date sort button | toggles `order`; label `Activity.sort.toggle` | user input |
| Type cell | event `type` translated `Activity.types.*` | fetched |
| Paired badge | `movement.pairingStatus === "paired"`; `Activity.paired` ("Paired") | derived |
| Grouped badge | `movement.group !== null` (the event belongs to a stored group) | derived |
| Pending badge | `movement.pairingStatus === "pending"`; `Activity.pending` ("Awaiting pairing") | derived |
| Unpaired badge | `movement.pairingStatus === "unpaired"`; `Activity.unpaired` ("Unpaired") | derived |
| Dismissed badge | `movement.pairingStatus === "dismissed"`; `Activity.dismissed` ("Dismissed") | derived |
| Disposed badge | `movement.pairingStatus === "disposed"`; `Activity.disposed` ("Disposed") — a person's declaration, never a search's verdict (ADR-0091) | derived |
| Amount cell | `getFiatAmountMinor(event)`, formatted signed fiat, wherever the guard gives a number — a recorded `0` renders as a zero in the settlement currency's minor scale (`€0.00`), never as an absent amount (**#286**, ADR-0043); `Activity.noAmount` ("—") where it gives `null` — a transfer, whose variant carries no `amountMinor` (ADR-0012), or an `amountMinor` that is `null`, the ordinary shape of a wallet receipt (`makeReceipt` writes `amountMinor: null`) | derived |
| BTC cell | `formatSignedBtc(event.sats, isIncoming(event))` | fetched + derived |
| Description cell | event `description`, else counterpart `description` (the counterpart on the page, or read by id when absent from it), else `Activity.notProvided` | fetched |
| Source cell | event `sourceLabel`, qualified as `<label> (removed source)` (`Activity.removedSource`) when the event's `sourceId` is non-null and matches no stored source (**#166**, ADR-0023); for a pair, `Activity.pairedSource` with both labels ordered origin → destination, each qualified on its own, so a pair across a removed and a live source marks only the removed operand and a counterpart whose source was removed is still named; `Activity.notProvided` when the entry's own `sourceLabel` is null; a counterpart with a null `sourceLabel` contributes no second operand; no qualification while the stored sources are unknown (the read is pending or failed); a deleted counterpart (no stored event by that id) leaves the entry's own qualified label alone | fetched + derived |
| Row open button | selects the event id | internal |

A row claimed by a stored group shows both badges: `Grouped`, and the member's
own `Paired` — never `Unpaired`. ADR-0037 makes a member `paired` with a null
`pairedEventId`, and ADR-0007 reads that status as a completed pairing, so the
two badges say different things and neither replaces the other.

The Source cell's qualification is ADR-0023's local-owned pair read as the
screen: `sourceId` decides whether the account still exists, `sourceLabel`
supplies the label, and the qualification is added beside it rather than inside
it — a removed label never becomes part of what the event remembers (**#166**).
The id is the only operand, so an event whose remembered label equals a live
source's label is still marked when its id matches nothing, and two removed
sources that shared a label leave indistinguishable marks. A `sourceId` of
`null` never marks: no source was recorded, which is not the same absence as a
source that is gone. Nothing is marked while the stored sources are unknown,
because an unresolved read is not an absent source.

### Movement construction (`_lib/activity.ts`)

| Element | Value | Source |
| --- | --- | --- |
| Rows | events filtered so a paired `selfTransferIn` and a group-member `selfTransferIn` **on the fetched page** are hidden, then mapped to a movement; a visible inflow whose outflow is absent from the page stays, with its counterpart read by id | derived (`_lib/activity.ts`) |
| Row key | event `id` | derived |
| Counterpart | the event whose id is this event's `pairedEventId` — on the fetched page when present there, otherwise read by id from the local store (`getEvent`) — or null when no stored event has that id, which is the deleted-counterpart case; a transfer-group member names no counterpart and keeps the group badge with its own label only | fetched + derived |
| Pairing status | the event's own `pairingStatus` (ADR-0007, ADR-0089, ADR-0091), or null for a row that is not a transfer | derived |
| Automatic pairing | after every statement import and every wallet receipt/outflow batch that wrote events, a pure core pass pairs pending `selfTransferOut`/`selfTransferIn` events with the same non-null `txid` when each side has exactly one eligible counterpart and `readMovement` accepts the pair, writing reciprocal `pairedEventId` values and `updatedAt: now` in one store transaction; it never touches `unpaired`, `dismissed`, `disposed`, `paired` or group-claimed rows or non-transfer events, and leaves ambiguous, refused and null-hash flows pending for the manual pair (ADR-0132) | derived (`packages/core/src/ledger/automatic-pairing.ts`, `apps/web/src/lib/db/automatic-pairing.ts`) |
| Group | the stored group claiming the event, or null (from the `transfer-groups` store) | derived |
| Pair candidates | events of the opposite transfer type whose `pairedEventId` is null (`isTransferWithoutRecordedCounterpart` admits `pending`, `unpaired`, `dismissed`, `disposed`, and a group member's `paired`, which the group claim has already excluded) and that no group claims — the manual override's own set, deliberately unfiltered by the automatic candidate rules: the wallet-output producer's transaction-hash equality when the outflow carries a non-null `txid`, with the `windowMs = 86_400_000` (24 hours) and `toleranceSats = 10_000` sats fallback when the outflow's `txid` is null, whose widths are chosen rather than measured (ADR-0027, ADR-0092, ADR-0131), and the pending-transfer pass's non-null hash equality with no band fallback, which leaves null-hash flows pending (ADR-0132); null-hash flows stay in this set for manual pairing | derived |
| Group candidates | every unclaimed **open** transfer (`pending` outflow, or `pending`/`paired`-with-null-id inflow) and every re-decidable `unknownBasisAcquisition` (the producer's own untouched receipt); an `unpaired` row is never offered, because it is never a group member (ADR-0037), and neither is a `dismissed` row, which is a person's claim rather than an open transfer (ADR-0089), nor a `disposed` row (ADR-0091) | derived |

### Pagination

| Element | Value | Source |
| --- | --- | --- |
| First button | icon-only double-chevron button with accessible name `Pagination.first` ("First page"); writes page 1 (the `page` parameter is omitted); disabled on page 1 | static copy + user input |
| Previous button | icon-only chevron button with accessible name `Pagination.previous` ("Previous page"); writes `page - 1` (omitted from page 2, landing on page 1); disabled on page 1 | static copy + user input |
| Numbered buttons | boundary-aware window: page 1 and the last page are always numbered, the current page's three-page span (`page - 1 … page + 1`) is merged with the first five pages near the start or the last five near the end, and a gap of two or more hidden pages renders a non-button visually `aria-hidden` ellipsis with an `sr-only` `Pagination.morePages` ("More pages") description while a single hidden page is filled in as its number; each numbered control exposes `Pagination.goToPage` ("Go to page N") and the current page carries `aria-current="page"` | static copy + user input |
| Next button | icon-only chevron button with accessible name `Pagination.next` ("Next page"); writes `page + 1`; disabled on the last page | static copy + user input |
| Last button | icon-only double-chevron button with accessible name `Pagination.last` ("Last page"); writes `totalPages`; disabled on the last page | static copy + user input |
| Page label | `Pagination.pageOf` ("Page {page} of {totalPages}") with the current page and `totalPages` — `max(1, ceil(filtered total ÷ 20))` over ledger events at the fixed page size 20, so a rendered page may hold fewer movement rows when a pair collapses. A page past the end clamps with the URL replaced to the last page, or to page 1 (parameter omitted) with the empty state when the filtered total is zero; an invalid value reads as page 1 (§URL state). Changing the type filter, the source filter, either date, the basis selection or the order resets the page to 1 | derived |
| Pager labels and accessible names | Shared `Pagination` namespace: `Pagination.label`, `.first`, `.previous`, `.next`, `.last`, `.pageOf`, `.goToPage`, `.morePages`; the root is a `<nav>` landmark named `Pagination.label` ("Pagination") holding buttons only, never anchors | static copy |
| Pagination presentation below the ledger container width | Below 40rem of the ledger card's own inline size (the ledger card is the named inline-size query container, not the viewport): a single non-wrapping row holding exactly the Previous button, the page label and the Next button, each button at least 44px tall, the label staying on one line; First, Last and the numbered window are not visible and not reachable, so the path to a far page in a narrow container is Previous/Next stepping. The controls stay mounted, hidden by container-query presentation rather than removed, and every per-control write above is unchanged. The one `<nav>` is `sticky bottom-0` inside the ledger card with an opaque background and top border, painting above the pinned table columns and below the sheet and dialog overlays; it stays visible and tappable while any of the table is in view and settles in normal flow below the table at the card's end | static copy + user input |
| Pagination presentation at and above the ledger container width | At and above 40rem of the ledger card's own inline size: First, Previous, the page label, the numbered window, Next and Last are all visible in one row in reading order, in one left-aligned cluster with a uniform small gap between adjacent controls rather than an edge-to-edge spread; the pager is in normal flow below the table, not pinned, and the button sizing is the unchanged compact-scale size | static copy + user input |

### Event detail sheet

| Element | Value | Source |
| --- | --- | --- |
| Sheet width | below `sm` the sheet spans the full viewport width through the Activity call-site override (`data-[side=right]:w-full data-[side=right]:sm:max-w-sm`), matching the source details drawer pattern; from `sm` upward it keeps the `sm:max-w-sm` cap, full height with internal scroll, and the vendored Sheet primitive is left unedited | static copy |
| Opening position | opens at its top with the event title and amount in view and the scroll port at its top; initial focus anchors at the sheet heading or popup rather than a control deep in the sheet | static copy |
| Sheet title | event `type` translated | fetched |
| Amount | `fiatMinor` absolute, formatted in minor scale, wherever `getFiatAmountMinor(event)` gives a number — a recorded `0` renders as the figure `€0.00` in that slot, never as the line (**#286**, ADR-0043); `Activity.detail.amountNotRecorded` in the same slot where it gives `null` — a transfer, whose variant carries no `amountMinor` (ADR-0012), or an `amountMinor` that is `null`, the ordinary shape of a wallet receipt | derived |
| BTC | `formatSignedBtc(event.sats, isIncoming(event))` | fetched + derived |
| Date | `occurredAt`, formatted long with time | fetched |
| Description | event `description`, else `Activity.notProvided` | fetched |
| Note | event `note`, else `Activity.notProvided` — kept rather than a removal candidate (ADR-0012), local-owned so a re-import and a wallet re-decision leave a stored value alone (ADR-0014), written by the edit affordance on this sheet (**#329**) | user input |
| Counterparty | event `counterparty`, else `Activity.notProvided` — the same reading as `note` (ADR-0012, ADR-0014, **#329**); the parser writes `null` and the demo fixtures' `"Strike"` is demo data, not a producer (ADR-0017) | user input |
| Reference | event `externalId`, else `Activity.notProvided` | fetched |
| Source | event `sourceLabel`, qualified as `<label> (removed source)` (`Activity.removedSource`) under the Source cell's rule — removed when `sourceId` matches no stored source, never while the sources read is unsettled; `Activity.notProvided` when `sourceLabel` is null | fetched + derived |
| Fee | event `feeSats`, formatted sats with the literal ` sats` suffix; `Activity.notProvided` when null | fetched |
| Classification | event `classification` translated, read only on an `acquisition` or `unknownBasisAcquisition`; `Activity.notProvided` when null | fetched |
| Basis provenance | event `basisProvenance` translated; a transfer carries none (ADR-0012, ADR-0007), so the row reads `Activity.notProvided` there | fetched |
| Estimated receipt inputs | shown for an estimated lot, so the estimate is reproducible from the sheet: its sats, its receipt date (the event's date), the BTC price used for the estimate, and the estimated amount, struck directly in the display currency and never FX-converted (ADR-0107). The same block is shown for an unresolved `selfTransferIn` — `pending`, `unpaired`, `dismissed`, or a broken pair (a `paired` inflow with no stored mutual counterpart) — which opened an open lot with `basisMinor === null` (ADR-0033): the entry's own sats struck at the nearest usable price at or before its receipt, in the display currency and never FX-converted, beside the Basis provenance row's `Activity.notProvided`. It is absent where no usable price point exists at or before the receipt (or no price series or display currency is available) — never a zero amount and never a later price (ADR-0034) — and absent for a validly paired inflow, a group-member inflow and any outflow, which open no such lot | derived |
| Converted lot inputs | shown for a lot whose recorded currency differs from the display preference, so the translation is reproducible from the sheet: the recorded amount and its currency, the FX rate used, and that rate's ECB date (the nearest published rate at or before the lot's acquisition date) (ADR-0107) | derived |
| FX inputs absent | a lot already denominated in the display currency names no FX rate — no conversion happened, and its FX impact is €0; a lot with no usable rate at or before its date names no rate either and falls into Home's unknown coverage, never a fabricated rate or figure | derived |
| Close control | `Activity.close` | static copy |
| Edit control | `Activity.edit.open`; opens the two inputs and the save and cancel controls below, on the entry the sheet was opened for | static copy |
| Note input | `Activity.detail.note` for its accessible name and its placeholder, seeded from the stored `note` each time the panel opens, so a refetch that lands while the panel is open leaves the typed draft in place; the Note row above keeps rendering the stored value while a draft is typed | static copy + user input |
| Counterparty input | `Activity.detail.counterparty` the same way, seeded from the stored `counterparty` | static copy + user input |
| Edit save | `Activity.edit.save`; writes `note` and `counterparty` and no other field through `setStoredLedgerEventText` (**#329**, ADR-0014), trimming each and storing `null` for an empty one; disabled while the write is pending, and the panel closes once the write lands | static copy + user input |
| Edit cancel | `Activity.edit.cancel`; closes the panel and writes nothing | static copy |
| Edit failure | `StorageWriteError` beside the save control, so a refused write leaves the panel open and both rows reading the stored values | static copy |

The two input rows above are derived at read and stored nowhere (ADR-0046):
the sheet names the recorded amount as stored, the rate and ECB date the
conversion froze at, or — for an estimated receipt — the sats, date, BTC price
and estimated amount the estimate was struck from, so either figure can be
recomputed from the sheet alone (ADR-0107).

The amount line is the copy #233 asks for — "Add the one line of detail-sheet
copy that explains the empty cell" — so this field list states the line the
ticket asked for rather than reading one back from the component (§8.5). It is
one line in the slot the figure would occupy, and it names no event kind: the
guard returns `null` for a transfer by shape (ADR-0012) and for an `amountMinor`
that is `null`; a recorded `0` is not one of its exits, and reaches that slot as a
figure (**#286**, ADR-0043).

### The residue line (shown for a floored wallet spend)

A `wallet-spend` outflow whose transaction reads as the floor shape — ADR-0052's
`deriveUnderivedSpends` over stored chain state — renders one paragraph below the
detail rows, naming the relation the rows carry and no cause (ADR-0053).

| Element | Value | Source |
| --- | --- | --- |
| Shown for | a `wallet-spend` outflow its own writer wrote — `isWalletSpendOutflow` recomputes its `id` and `externalId` for the row's own `sourceId` (ADR-0040, ADR-0014) — whose `txid` carries an `UnderivedSpend` entry and which records a `feeSats`; never for an imported `selfTransferOut`, a `wallet-spend` id another wallet's writer computed, or any other row that happens to carry the same `txid`. The entry is keyed by `txid` alone, so a second source's own row over the same transaction renders the same figures | derived |
| Copy | `Activity.detail.residue` with the three figures: the recorded figure is the sum of the rows the wallet spent, because the wallet's own outputs of that transaction sum to more than those rows, and the row's fee is named separately. It names no story — no co-spend, no other party, no unwalked history | static copy |
| Spent rows | the entry's `spentSats`, formatted sats | derived (`deriveUnderivedSpends`) |
| Own outputs | the entry's `ownSats`, formatted sats | derived (`deriveUnderivedSpends`) |
| Fee | the event's own `feeSats`, formatted sats — the figure the Fee row above already renders, never a second one | fetched |
| Absent | when chain state is missing (a restore clears it, ADR-0026), pending or failed: the sheet renders every other row, with no error state and no zero for a missing sum. The line is read per render and never stored (ADR-0046) | derived |

### Entry actions (delete and reassign)

Both actions act on **the entry the sheet was opened for**, not on the movement
the row folds: a paired entry's counterpart is left stored and reads as ADR-0033's
broken pair, and a group member's deletion leaves the `transfer-groups` row and
reads as ADR-0037's group record that does not apply (ADR-0057). A deletion
landed above can be taken back in the same session (ADR-0100): the Undo rows
below state the control, its copy keys, its one-transaction effect, the
source-gone refusal and the reload loss.

| Element | Value | Source |
| --- | --- | --- |
| Delete control | `Activity.delete.action`; opens the confirmation for the selected entry | static copy |
| Delete confirmation | title `Activity.delete.title`, description `Activity.delete.description`, confirm `Activity.delete.confirm`, cancel `Activity.delete.cancel`; the confirm is disabled while the write is pending. The description says the entry leaves this device's ledger and the other entries and accounts are untouched, and it promises no return in the dialog itself: the undo bar that follows a landed deletion is the rows below (ADR-0100); the deletion leaves a `deleted-events` tombstone beside the removed row, so a re-import of its statement and a rescan of its wallet write nothing back (ADR-0062) | static copy |
| Delete effect | removes exactly the selected event id from the `events` store through `deleteStoredLedgerEvent`, and writes the id with the deletion's `deletedAt` and provenance copied from the removed row at delete time — `occurredAt`, `type`, `sats`, `sourceLabel` and `description`, with null copied as null and a later source rename or removal leaving the captured fields unchanged — into the `deleted-events` store inside the same transaction, so the producers that wrote the entry write nothing for it again; legacy tombstones with absent provenance are accepted and never rewritten; writes no counterpart, no group, no source and no stored key; a dismissed confirmation writes nothing; a failed write leaves both stores as they were and is reported at the control with `StorageWriteError` (ADR-0028, ADR-0062, ADR-0128) | user input |
| Undo control | `Activity.delete.undoMessage` beside the `Activity.delete.undo` button, rendered by `ActivityScreen` after the sheet closes while the snapshot is held; the snapshot is in-memory screen state in the delete hook, never a store, so nothing persists it | static copy + internal |
| Undo effect | re-inserts the captured row exactly as stored — `sourceLabel`, pairing fields and `updatedAt` included, never re-derived — and deletes its tombstone in the one transaction through `restoreStoredLedgerEvent` and the port's `restoreEvent`; a landed undo invalidates the `ledger` key alone (ADR-0054, ADR-0100) | user input |
| Undo refusal | when the captured row's non-null `sourceId` is no longer a stored source, nothing is restored, the tombstone stands, nothing is invalidated and `Activity.delete.undoSourceGone` is shown; a `sourceId` of `null` names no source and is never refused (ADR-0023, ADR-0100) | derived |
| Undo loss | a second deletion replaces the snapshot, so only the most recent deletion can be taken back; a reload drops the screen state, the affordance is gone, the entry stays deleted and its tombstone stands; a landed delete-all (`clearLocalData()`) and a landed restore (one whose swap committed) likewise end the window and clear the notice, and a later undo press writes nothing, while a restore that fails before its swap leaves the window open (ADR-0100, ADR-0103, ADR-0129) | internal |
| Readings that resume, none rewritten | undo writes no survivor `pairingStatus`/`pairedEventId`, no `transfer-groups` membership and no `utxos.linkedEventId`: with the row back the survivor stops reading as ADR-0033's broken pair, a group its member rejoins applies again under ADR-0037's reading while a group the restored row never belonged to still does not apply, and a carried `linkedEventId` names a stored event again (ADR-0057, ADR-0063, ADR-0071, ADR-0100) | derived |
| Reassign label and select | `Activity.reassign.label`; options are the stored `sources` other than the entry's own, labelled by `Source.label`; `Activity.reassign.placeholder` | static copy + derived (`sources` store) |
| Reassign confirm | `Activity.reassign.confirm`; disabled until an account is chosen; writes `sourceId` and `sourceLabel` from that one row in one update and keeps the event's `id`, `externalId` and pairing fields | static copy + user input |
| No other account | `Activity.reassign.noTargets` in place of the select when no stored source other than the entry's own exists; the reassignment panel is absent while the stored sources are unknown | static copy + derived |
| Failure | `StorageWriteError` at the control that was used | static copy |

Any stored account is a legal target, a `wallet` one included. Because the
reassignment keeps the event's `id` and `externalId`, a moved `wallet-spend`
outflow fails the guard §"The residue line" states — `isWalletSpendOutflow`
recomputes both from the row's new `sourceId` — so its residue line is never
rendered and no later version-6 pass derives its `sats`; Home's `underivedSpend`
count still counts the transaction, because it is read from the stored `utxos`
rows. A receipt moved between wallets keeps its id, so `utxos.linkedEventId`
still names it. A producer pass neither re-creates the row it did not write nor
reclaims it: a deletion is not written back, because the tombstone it leaves
stops the producer that would have written it, while a reassignment is not
reclaimed at all (ADR-0057, ADR-0062). A second stored `wallet` account that
also spent the moved outflow's transaction
does write its own outflow beside it, so that movement then shows two pending
outflows and no receipt is written for its own output; ADR-0057 states the same
limit.

### Declaration panel (shown for a `pending` outflow with no recorded counterpart)

| Element | Value | Source |
| --- | --- | --- |
| Shown for | an event `isOpenOutflow` admits — a `selfTransferOut` whose `pairingStatus` is `pending` and whose `pairedEventId` is `null`; never a `pending` inflow, a `paired` row, an `unpaired` row or a row already `disposed` (ADR-0091) | derived |
| Title | `Activity.declareDisposal.title` | static copy |
| Description | `Activity.declareDisposal.description` — the sats stop being counted as the person's and nothing is recorded as a sale; linking the transfer to a counterpart undoes it | static copy |
| Confirm button | `Activity.declareDisposal.action`; disabled while the write is pending | static copy |
| Effect | writes `pairingStatus: "disposed"` with `pairedEventId` left `null` through `declareDisposalStoredLedgerEvent`, so the walk consumes the outflow's sats exactly as `unpaired` does; a refused write leaves the row as it was and is reported with `StorageWriteError` at the control | user input |
| Reversal | none on this panel: the row stays a pair candidate of the opposite direction, and a manual pair writes `paired` over the declaration (ADR-0091) | derived |

### Pairing panel (shown for a transfer without a counterpart that has candidates)

| Element | Value | Source |
| --- | --- | --- |
| Title | `Activity.link.title` | static copy |
| Candidate select | candidates rendered as `date · sourceLabel · signed BTC` | derived |
| Candidate placeholder / aria label | `Activity.link.placeholder`, `.select` | static copy |
| Confirm button | `Activity.link.confirm`; disabled until a candidate is chosen, while pending, or when the pair would create sats | static copy + derived |
| Excess message | `Activity.link.excess` with the difference `readMovement` names; shown and the save disabled when `readMovement` refuses the pair | derived |
| Effect | writes the reciprocal `pairedEventId` and `pairingStatus: "paired"` to the local ledger through `pairStoredLedgerEvents`; a refused assertion writes nothing | user input |

### Classification panel (shown only for `unknownBasisAcquisition`)

| Element | Value | Source |
| --- | --- | --- |
| Title | `Activity.classify.title` | static copy |
| Reason select | `RECEIPT_CLASSIFICATIONS`; label `Activity.classify.reasonLabel`, placeholder `.reasonPlaceholder` | user input |
| Basis input | decimal string, converted with `toMinorUnits(value, 2)`; label `.basisLabel`, placeholder `.basisPlaceholder` | user input |
| Confirm button | `Activity.classify.confirm`; disabled until reason and a finite non-negative basis are entered | static copy + derived |
| Effect | writes `classification` and the basis as `amountMinor` to the local ledger through `classifyStoredLedgerEvent` | user input |

### Grouping panel (shown only where a single counterpart cannot balance the row)

| Element | Value | Source |
| --- | --- | --- |
| Offered when | the row is an open transfer (`isOpenTransfer`), no pair candidate is accepted by `readMovement`, and at least one group candidate exists | derived |
| Title / description | `Activity.group.title`, `.description` | static copy |
| Candidate checkbox | one per group candidate, labelled `date · sourceLabel · signed BTC`; no new copy | derived |
| Sums | `Activity.group.sums` renders `readMovement`'s own `outflowNetSats` and `inflowSats` | derived |
| Excess message | `Activity.group.excess` with the difference; shown and the save disabled when `readMovement` refuses the selection | derived |
| Shortfall | `Activity.group.residual` with the reading's own `unplacedSats`; shown only once the selection carries both an outflow and an inflow, the accepted direction, never an error | derived |
| Confirm button | `Activity.group.confirm`; disabled until a selection makes a valid movement, while pending, or on an excess | static copy + derived |
| Effect | re-decides the selected receipts in place, marks every member `paired` with `pairedEventId: null`, and writes the group in one transaction through `groupStoredLedgerEvents` | user input |
| Refusal | writes nothing: no event, no group, no partial pairing | derived |

### Saved movement (shown when the event belongs to a group)

| Element | Value | Source |
| --- | --- | --- |
| Title | `Activity.group.saved` | static copy |
| Members | `Activity.group.members` with the group's outflow and inflow counts | derived |
| Outflows / inflows | `Activity.group.outflows`, `.inflows` from the group's `MovementSummary` | derived (`computeLots`) |
| Unplaced | `Activity.group.unplaced` (`unplacedSats`) | derived (`computeLots`) |
| Unplaced basis | `Activity.group.unplacedBasis` (`unplacedBasisMinor`), `Activity.group.noResidual` when the movement balances, `Activity.group.basisUnknown` when the unplaced sats were not drawn or the tail carries no recorded basis | derived (`computeLots`) |
| Ungroup button | `Activity.ungroup`; deletes the group and returns its members to `pending`, restoring re-decided receipts | user input |

### Unlink

| Element | Value | Source |
| --- | --- | --- |
| Button | `Activity.unlink`, shown when `pairedEventId !== null` | derived |
| Consequence copy | `Activity.unlinkConsequence`, rendered beside the button wherever the button is shown: the sats stay counted in the holdings and nothing is realised, with no claim about a search | static copy |
| Effect | clears the reciprocal link in the local ledger through `unpairStoredLedgerEvents`, writing `pairingStatus: "dismissed"` on both sides so the two rows read a person's claim and the lots stay open (ADR-0089); a group member has no `pairedEventId`, so its affordance is **Ungroup** above | user input |

## Contract additions this screen forced

| Addition | Why | Confidence |
| --- | --- | --- |
| `LedgerEventPageQuery` (`page`, `pageSize`, `order`, `type`, `sourceId`, `from`, `to`, `basis`, `ids`) and `LedgerEventPageResult` (`data`, `total`), both declared in `packages/core` | The feed is offset-paginated per §4.3's offset case: a static local table where direct page jumping is required. The port declares the query and its filtered `total` (ADR-0108, superseding ADR-0018's cursor clause), and the screen pages the local store through `queryEventPage` rather than an HTTP route. | `page` is 1-based and `pageSize` defaults to 20 and caps at 100 (§4.3); this screen fixes the size at 20 and derives its page count from `total` under the current type filter (§Pagination). `order` is the feed's own query parameter and never replaces `page` (see Unknowns). `type` filters the port query. `basis: "noRecordedBasis"` is the entry-level no-recorded-basis filter (#632): it matches an `unknownBasisAcquisition` with `amountMinor: null` — any recorded figure excludes it, a recorded `0` included (ADR-0043), and the stored `estimated` receipt of ADR-0093/ADR-0097 alike — and a `selfTransferIn` whose `pairingStatus` is `pending` or `unpaired`. A `paired` inflow (a group member with a null link and a broken pair included, ADR-0037), a `dismissed` inflow (ADR-0089) and every other variant are excluded. The predicate is derived over stored events at query time and stored nowhere (ADR-0046); classifying a matched receipt or pairing a matched inflow removes it on the next read. `basis` combines with `type`/`sourceId`/`from`/`to` by AND, and `total` counts the filtered set. `ids` (#633) is an ids selection beside it: omitted means no restriction, a present selection restricts to events whose `id` is in it as a set (a duplicated id matches its entry once, and a present empty selection matches nothing at the repository layer; the URL layer reads absent/empty values as no selection instead). `ids` combines with `basis`/`type`/`sourceId`/`from`/`to` by AND, and `total` counts that intersection. The intersection is the decided landing of the Home link: an origin id #631 carries whose stored event fails the basis predicate above (a `dismissed` or broken-pair `selfTransferIn`, a stored-`estimated` receipt, a recorded-zero basis) does not land, and a row whose origins all fail it lands on the empty filtered list. |
| `POST /ledger/events/:id/pair` with `PairLedgerEventRequestBody` | Manual pairing must be overridable (#30), and a persisted link stops a later import re-pairing a corrected movement. | Design decision. |
| `DELETE /ledger/events/:id/pair` | Unpairing is the other half of an overridable link. | Design decision. |
| `PATCH /ledger/events/:id/classification` with `ClassifyLedgerEventRequestBody` | An unknown-basis acquisition needs a user-supplied reason and basis (#30, #39). | Design decision. |
| `LedgerEvent.pairedEventId`, `.classification`, `.basisProvenance`, `.counterparty`, `.note`, `.feeSats`, `.externalId` | Every detail row and the pairing/classification panels read one or more of these. | Field presence and per-variant ownership are settled by ADR-0012: the base carries `counterparty`, `note`, `feeSats` and `externalId`, and `classification`, `basisProvenance` and the transfer-only fields belong to their variants. |

Since #93 the screen writes pairing, unpairing and classification to the
local store through the core repository port, not to the three mutation
endpoints above. Those rows record what the screen forced while it ran
against MSW; the routes are removed with the rest of the temporary ledger
API in T4. The Activity field list below is the current specification for
the screen.

## The union decision, as this screen resolved it (ADR-0012)

The detail sheet used to render `note`, `counterparty`, `feeSats`, `classification`
and `basisProvenance` for **every** event, and the table called `isTransfer`,
`isIncoming` and `getFiatAmountMinor` on every event, while a discriminated union
(ADR-0005, ADR-0011) gives some of those fields to some variants only. ADR-0012
settled the fields per variant rather than on a shared flat base: `amountMinor` is
absent from transfers, `classification` is absent from transfers and disposals,
and `basisProvenance` is absent from transfers.

The sheet therefore narrows per variant, and reads nothing a variant does not
carry: the amount only where the event has one, the classification only on an
`acquisition` or `unknownBasisAcquisition`, the basis provenance only where the
variant carries it, and the pairing and grouping panels only on a transfer. The
base still supplies the rows every variant has — date, description, note,
counterparty, reference, source and fee — so those rows read the same shape for
every event.

## Readings this screen records

- **A transfer has no fiat amount, not a zero one.** A `selfTransferOut` and a
  `selfTransferIn` carry no `amountMinor` at all (ADR-0012), so
  `getFiatAmountMinor` returns `null` for them and the amount cell reads
  `Activity.noAmount` while the detail sheet renders
  `Activity.detail.amountNotRecorded` rather than a figure. #224's non-goal is the
  same answer: nothing was paid or received, so nothing is shown. The guard has
  one further exit, and it reaches the same line: an `amountMinor` that is
  `null`, the ordinary shape of every receipt the wallet producer writes, which
  the producer never values (ADR-0027) — `makeReceipt` writes
  `amountMinor: null`, a statement's candidate replaces the receipt with a paired
  transfer, and a basis reaches it only through the user's classification, which
  fills `amountMinor` and retypes it to `acquisition`. A recorded `0` does not
  take that exit: since **#286** it reaches the figure slot as a zero (ADR-0043),
  so a source that recorded nothing is not read as a source that said nothing.
  ADR-0012 left that distinction to #32, which closed without it; ADR-0043
  supersedes its sentences on this guard.
- **A `pending` or `dismissed` outflow is still counted as the user's; a
  `disposed` one is not.** Until a completed counterparty search finds no match,
  a `pending` `selfTransferOut` consumes nothing — the fee included — realises
  nothing, and its lot stays open against the source it left, so its sats stay in
  the holdings and the `Pending` badge's "Awaiting pairing" is the status of a
  provisional movement, not of a loss (ADR-0033 §"The pending reading",
  ADR-0007). The manual unlink reads the same way: it writes `dismissed` on both
  sides of the pair and realises nothing, so the holdings keep the outflow's sats
  and the `Dismissed` badge names a person's claim rather than a disposal
  (ADR-0089). A search that completes with no match writes `unpaired`, which is a
  disposal and realises — but only when no unclaimed receipt sits inside its
  withhold band, `[outflow.occurredAt, outflow.occurredAt + withholdWindowMs]`, a
  whole multiple of the pair window: a `pending` `selfTransferIn` with a null link
  or a re-decidable `unknownBasisAcquisition` there is one the group panel could
  still claim, so the movement stays provisional and the outflow stays `pending`
  (ADR-0090). A re-decidable receipt that matches on amount
  (`|movedSatsOf − receipt.sats| <= toleranceSats`, no window on its date)
  withholds the verdict however long ago the outflow occurred, and an outflow
  already sealed `unpaired` pairs again when a later pass finds one
  (ADR-0113). The wallet receipt pass a statement import runs may write it
  (ADR-0032, ADR-0042), exactly as a scan's pass does. A person who says the sats
  are not theirs writes `disposed` instead: the walk consumes the outflow's sats
  as it does for `unpaired`, so the row leaves the holdings and the
  `pendingOutflow` warning, and the realisation carries no proceeds and no gain
  (ADR-0091). Home's `pendingOutflow` warning says the same in one line — those
  transfers are "still counted as yours" — and counts a `dismissed` outflow once;
  the two screens read one engine state.

## Unknowns

None of the seven unknowns this section used to carry is open. **#287**
decided each: four are answered by a decision record or by the tree —
`page` (and the cursor it replaced, ADR-0108), the date-only sort and
`order` — two are shipped by
this change (the `note` and `counterparty` producers below), and one is
answered by ADR-0092 (the pairing bands' widths).

- **The manual pair-candidate set stays unfiltered, and the bands' widths have
  a record.** `getPairCandidates` offers every opposite transfer that records no
  counterpart (`isTransferWithoutRecordedCounterpart` admits `pending`,
  `unpaired`, `dismissed` and a group member's `paired`, the last already
  excluded by the group claim), applies no amount or time filter, and the panel
  refuses the ones `readMovement` rejects (an excess). The automatic producer's
  primary key is transaction-hash equality when the outflow carries a non-null
  `txid`, with the window and tolerance deciding when the outflow's `txid` is
  `null` (ADR-0131); those parameters are ADR-0027's, hold no core default and
  are 86 400 000 (24 hours) and 10 000 sats, chosen rather than measured
  (ADR-0092); the measurement is filed as #496, never #33's — that issue closed
  without measuring them (ADR-0015). ADR-0042's `unpaired` evidence reads two bands:
  the accounting bound `outflow.occurredAt + windowMs`, and the withhold band
  `outflow.occurredAt + withholdWindowMs`, which `wallet-receipts.ts` derives as
  a whole multiple of `WALLET_PAIRING_WINDOW_MS` — 14 times in this change
  (ADR-0090) — so a different window moves both. Beside the two bands,
  ADR-0113's amount-matching withhold is unbounded in time: it reads the
  pair tolerance alone, and a sealed `unpaired` outflow is its candidate.
- **The page position is offset, and the ledger port carries no cursor.**
  `useLedgerEvents` derives `hasPreviousPage`/`hasNextPage` from the page and
  `totalPages`, and moving writes the `page` parameter (§Pagination).
  `queryEvents`, `LedgerEventQuery` and their `(occurredAt, id)` codec are
  removed (ADR-0108, superseding ADR-0018's cursor clause). `prevCursor`
  survives only on the §4.3 envelope the chain-history relay reads
  (ADR-0079), which this screen does not use.
- **No `direction` is sent.** An offset page carries `page` and `pageSize`;
  going back is a write of `page - 1`, not a backward cursor walk. There is
  no `direction` on `LedgerEventPageQuery` (ADR-0108).
- **`note` is kept, and its producer is the edit affordance on this sheet
  (#329).** ADR-0012 retains it pending a producer; it is local-owned
  (ADR-0014), so a re-import and a wallet re-decision leave a stored value
  alone; a `null` renders `Activity.notProvided`; and the sheet's own edit
  control writes it, trimming the input and storing `null` for an empty one.
- **`counterparty` is kept, and its producer is the same edit on this sheet
  (#329).** It carries `note`'s reading. The parser writes `null` and the demo
  fixtures set `"Strike"`, which ADR-0017 makes demo data rather than a
  producer.
- **Only the date column sorts, as this screen's scope.** The type filter, the
  source filter (#609), the explicit from/to date range (#601, #610) and the
  date order are what this screen carries. The date range lives only in URL
  state (§URL state) and converts to half-open local-day bounds at read; no
  further date-range filter work is deferred.
- **`order` is the feed's own query parameter, not a §4.3 conflict.** §4.3's
  offset case enumerates `page` and `pageSize` and says nothing about a sort
  or a filter, and `type` sits outside that list the same way. `order` never
  replaces `page` — every query sends both — and changing it removes the
  `page` parameter (§URL state), and neither the standard nor the query
  changes for it (ADR-0108).

## Removal candidates — fields no element renders

- `LedgerEvent.createdAt`, `LedgerEvent.updatedAt` (`SyncMetadata`) — not
  rendered here or on Sources.
- `activityMutations` are covered by their local-ledger writes; no other field is unread.

The ledger port's cursor query and its codec are removed (ADR-0108);
`prevCursor` and `direction` survive only on the §4.3 cursor envelope the
chain-history relay reads, which this screen does not use.
