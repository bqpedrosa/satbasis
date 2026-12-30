# Field list — Sources

Per-screen field list for `apps/web/src/app/(app)/sources`, required by #40 and
consumed by #43 ("Consolidate the API contract and field list").

Value sources are named using #34's vocabulary: **event log**, **derived**,
**fetched**, **cached**, **user input**.

## Scope of this pass

#40 builds the screen against an in-memory adapter, not a real repository. Two
consequences worth carrying into #43:

- **Sources are local, not HTTP.** There is no `apps/api/sources` endpoint and
  there must not be one: a wallet descriptor is never transmitted (`README.md`,
  `CONTRIBUTING.md` §5.4) and a Strike key only ever travels to Strike (#33).
  The contract below is therefore the shape of the **repository port** (#30) and
  of local UI state, not of a relay route.
- **A source is the account (ADR-0023).** A `strike` account is one row whether
  it receives an API key, statements, or both. An intake addresses an existing
  account or creates one; importing a later statement never adds a row.
- **The address scan and the CSV parse are real, and the Strike key check is
  not.** Adding a descriptor derives both chains on the device and walks them
  through the chain-query relay one address at a time, persisting the addresses
  and their unspent outputs (#184); the Strike CSV import reads, parses, merges
  and persists the chosen files against the local ledger (#97). The Strike key
  check is still a fixture in `apps/web/src/lib/source-intake.ts`. Descriptor
  validation is real — prefix, network, base58check integrity and account depth
  — because it is pure, cheap and is itself an acceptance criterion.

## Screen

| Element | Value | Source |
| --- | --- | --- |
| Page title | `Shell.nav.sources` | static copy |
| "Add source" button | label | static copy |
| Column headers: source, type, status, last synced, actions | `Sources.columns.*` | static copy |
| Row: label | `Source.label` | user input at creation, fetched from the port afterwards |
| Row: type | `Source.kind` (`strike`, `coinbase`, `wallet`, `manual`), translated via `Sources.kinds.*` | fetched |
| Row: status badge | `Source.status` together with `Source.lastSyncedAt`: an `active` source whose `lastSyncedAt` is `null` renders `Sources.statuses.neverSynced` ("Never synced"); every other reading renders `Source.status` translated via `Sources.statuses.*` — `active` carrying a stamp renders "Active", and `syncing`, `error` and `disconnected` render exactly as stored in either stamp reading, uniformly across kinds | fetched + derived |
| Row: last synced | `Source.lastSyncedAt`; a wallet row states the elapsed age derived from that timestamp and the clock through `Sources.wallet.row.age`, and `null` renders `Sources.neverSynced` | fetched + derived |
| Row: last error | `Source.lastError` | fetched |
| Row: sync now | label, offered for a wallet in every status | static copy |
| Row: extend | `Sources.wallet.row.extend` — "Search the next 100" — offered whenever either chain has not proven its 20-address gap, at any depth, with no address count read — a chain that stopped before proving its gap offers it whichever address the stop landed on, and a walk whose stored rows prove the gap does not (ADR-0031's row-derived rule, ADR-0078, ADR-0084) | derived from chain state |
| Row: extension answer | per chain: the boundary branch or the `observedBeyond` fact that replaces it, the depth walked, whether addresses beyond the previous range were in use, and the addresses, outputs and receipts the walk reached | derived, transient |
| Row: label button | `Sources.details.openLabel` with `Source.label` as the accessible name of the row's label control — a real button on every row showing `Source.label`; it opens the account's source details drawer on its Statements tab — or, for a `wallet` source, on its wallet panel, below (ADR-0075) | derived |
| Row: reconcile button label | `Sources.reconcile.openLabel` with `Source.label`, offered on a `strike` row alone; it opens the account's reconciliation record (ADR-0085) | derived |
| Row: remove button label | `Sources.remove` with `Source.label` | derived |
| Empty state | `Sources.empty` | static copy |
| Failure state | `Sources.error`, or `Sources.offline` when offline | static copy + derived (`navigator.onLine`) |
| Retry button | label | static copy |

## Add-source dialog

Shared, across all four intakes: API key, Strike statements, Coinbase
statements, wallet descriptor. The selector is `INTAKE_KINDS`, labelled from
`Sources.intakes.*` — it names flows, not source kinds, and never reads
`Sources.kinds.*`.

| Element | Value | Source |
| --- | --- | --- |
| Title, description | `Sources.addTitle`, `Sources.addDescription` | static copy |
| Intake selector | `INTAKE_KINDS` — `strikeKey`, `strikeCsv`, `coinbaseCsv`, `wallet` — labelled and described by `Sources.intakes.*` | static list + static copy |
| Account selector (both Strike intakes and the Coinbase intake) | the existing accounts of the intake's own kind — `strike` for the two Strike intakes, `coinbase` for the Coinbase one — plus "New account", defaulting to the newest account of that kind | fetched (`useSources`) |
| Label field | `Source.label`; shown only when creating an account, required, stored trimmed | user input |
| Label requirement | `Sources.labelRequired` | derived (non-empty after trim) |
| Duplicate label refusal | `Sources.duplicateLabel` with the existing account's label | derived (creation-time check) |

**The label is unique at creation.** A new source (of any kind) whose trimmed,
case-insensitive label equals a stored label, also trimmed and compared
case-insensitively, is refused and the existing account is named. Nothing is
written. There is no auto-suffix and no extra identifier column: two accounts
are told apart by their distinct labels. The rule applies at creation only — a
restore writes the file's labels as stored and does not enforce it (ADR-0021,
ADR-0023). The check is single-tab.

Targeting an existing account requires no label and creates no row. Creating an
account does.

**The descriptor is unique at creation.** A wallet intake whose account is
already stored is refused at the descriptor field, naming the stored source,
whatever its label, its status and the spelling of the key: an `xpub` and a
`zpub` of one account are one account, because the comparison reads the account's
chain code and public key rather than the string. The refusal writes no source,
address or chain-state row and starts no scan. The rule's scope is the label
rule's: creation only. A restore writes the file's rows as stored and does not
enforce it (ADR-0021), and a log an older build wrote with two sources over one
account is read through ADR-0036's election (ADR-0049).

### Strike API key

| Element | Value | Source |
| --- | --- | --- |
| Field description | `Sources.strikeKey.description` | static copy |
| Key field | never rendered, logged or cached; read only at its call site | user input |
| Keep-on-this-device opt-in | `Sources.strikeKey.optIn`, off by default | user input |
| Privacy statement | `Sources.strikeKey.privacy` when the opt-in is off, `Sources.strikeKey.privacyStored` when it is on | static copy |
| Rejection message | `Sources.strikeKey.rejected` | derived from the key check |
| Key-was-not-stored refusal | `Sources.strikeKey.notStored` with the account's `label`, shown when the account is kept and its key is not | derived |

With the opt-in off nothing durable is written, matching the original "never
persisted" contract; the value stays in module scope for the session and is what
a reconciliation uses when no key is stored (ADR-0085). With it on, the key is
written to the dedicated `strike-keys` store keyed by the source id and read only
through `readStrikeKey` (#96, #90); no list read returns it. A stored key leaves
the browser in two directions only: inside the `.satbasis` backup a person exports (legacy `.zksats` files still restore),
whose passphrase-encrypted payload carries it (ADR-0020, and a restore writes the
rows back per ADR-0021), and as the `Authorization` header of the two reads a
reconciliation makes against Strike (ADR-0085). A key may be added to an account
that already holds statements; the account row is not created a second time.

Every refusal this control produces is true of what survived (ADR-0028). The key
check runs before an account is resolved, so a rejected key leaves no row. An
account this submission created whose key write then fails is removed again
inside the same submission, so the shared `Errors.storageWrite` message
("nothing was saved") is true and the label is free for the next attempt; only
the row this submission created is removed, and a stored account is never
discarded whatever it owns — an event, a delivery stamp or a stored key
(ADR-0023 D3). An account that was already stored keeps its row, its label and
its stamp, and the control names it under `Sources.strikeKey.notStored` instead
of the shared message; a created account reports that same refusal when its own
removal fails and the row survives, which is why a retry with that label is
still refused as a duplicate. This control writes no event and no delivery
stamp, so a refusal leaves neither behind (ADR-0060).

### Strike CSV export

| Element | Value | Source |
| --- | --- | --- |
| Field description | `Sources.strikeCsv.description` | static copy |
| Dropzone label, choose-files button | `Sources.strikeCsv.dropzone`, `.chooseFiles` | static copy |
| File input | real `<input type="file" multiple accept=".csv,text/csv">`, keyboard reachable | browser |
| Chosen files | name and UTF-8 contents — the contents are parsed into events and deposits | user input |
| File count | derived from the chosen names | derived |
| Import report: per file name | `CsvImportReport.fileName` | parser output |
| Import report: imported | `CsvImportReport.imported` — the merge's new events over the event log plus the deposits this import newly stored | derived |
| Import report: skipped | `CsvImportReport.skipped` — the rows the import did not take, for both reasons it counts: a row with an unfinished status, and a row whose event id a `deleted-events` tombstone holds, which a re-import passes over so a deleted entry stays deleted (ADR-0062) | parser output + merge result |
| Import report: updated | `CsvImportReport.updated` — the merge's count over stored events | derived |
| Import report: duplicated | `CsvImportReport.duplicated` — the merge's no-change count over the event log plus the deposits already in the deposits store | derived |
| Import report: out of scope | `CsvImportReport.unrecognisedRows[]` filtered by `csvImportRowClass(reason)` — always none for this dialect, which emits no `unrecognisedAsset` row (ADR-0045, ADR-0046) | derived |
| Import report: unrecognised rows | `CsvImportReport.unrecognisedRows[]` — line, raw text, reason code; each entry is out of scope or not read, by its code | parser output |
| Import report: reason text | `CsvImportRowReason` translated via `Sources.report.reasons.*` | derived |
| Import report: summary line | one line above the per-file detail: `imported`, `updated` and `duplicated` summed over every `CsvImportReport`, plus the not-read rows of `unrecognisedRows[]` counted by `csvImportRowClass(reason)`; the out-of-scope rows are counted on the same line under their own muted figure and are never added into the figure that could not be read (ADR-0045, ADR-0046) | derived |
| Import report: per-file detail | collapsed by default behind one disclosure per `CsvImportReport.fileName`, which names the file (`aria-expanded`) and reveals that file's own counts and, per non-empty row class, a collapsed summary naming its derived count (`aria-expanded`); expanding a summary reveals only that class's compact one-line rows (line number and translated reason); `skipped` stays per file, so the summary does not carry it | derived |
| Import report: raw row | `CsvImportUnrecognisedRow.raw`, behind a disclosure that starts closed, under the compact row's line number and translated reason | parser output |
| Receipts write failure | `Sources.strikeCsv.receiptsError`, shown beside the import report when the statement, its deposits and the per-file report were saved but the wallets' receipts were not | derived |
| Partial import refusal | `Sources.strikeCsv.partial`, shown beside the import report when some files were stored and a later write failed; it names the account, the files that landed and the names that did not, and its empty form says nothing is left to import | derived |

A statements intake into an existing account adds no Sources row. Its events
are attributed to that account, and `Source.lastSyncedAt` advances to the
submission's `now` after the import, even when every row was a duplicate.
What a landed file leaves behind is one statement record per file, keyed by the
account and the file name (ADR-0075). It carries the file's name, the dialect
that parsed it, the instant it landed, the `{from, to}` bounds of the rows it
produced and every row it could not read, and it carries no count of the import
report — that is the dialog's figure, not the account's (ADR-0046).

| Element | Value | Source |
| --- | --- | --- |
| Row action | the row's label control, a real pointer `<button>` underlined only on hover, with no underline at rest, on every source row showing `Source.label`, its accessible name `Sources.details.openLabel` with the account's label; it opens the source details drawer (a `Sheet` composed at `w-full sm:max-w-2xl`, the vendored primitive unedited) on its Statements tab for a `strike`, `coinbase` or `manual` source and on its wallet panel for a `wallet` source, with no URL or query state read or written | static copy |
| Drawer heading | the plain `Source.label` on every tab and every kind — never "{label}'s statements" | user input |
| Statements: description | `Sources.statements.description`, rendered only inside the Statements tab/panel (the default tab for `strike`, the sole panel for `coinbase` and `manual`; a `wallet` drawer renders the wallet panel instead and never this copy) and nowhere in the drawer, header included, while the Api Key tab is active | static copy |
| Statements: add a statement | the bound preset matching `Source.kind` — `StrikeCsvForm` for a `strike` source, `CoinbaseCsvForm` for a `coinbase` source — rendered above the entries figure and the records, with no account picker and no label field: the bound target is the drawer's stored account and the kind is fixed by the source, so a submission resolves that account (`resolveSource`) and adds no Sources row. Wallet and manual drawers render no add form. The import report shows inline in the drawer and its Done returns to the intake form. | derived from `Source.kind` |
| Statements: file name | `StatementRecord.fileName` | stored record |
| Statements: format | `StatementRecord.format` through `Sources.statements.formats.*`, so the screen names the dialect | stored record |
| Statements: period | `StatementRecord.period` — the earliest and latest `occurredAt` among the file's events and its Strike deposits; `Sources.statements.noPeriod` when the file produced no dated row | stored record |
| Statements: landed | `StatementRecord.importedAt`, the submission's `now` the delivery stamp also took (ADR-0023 R5); records render most-recently-landed first (descending `importedAt` at presentation only — the store, key and read contract are unchanged) | stored record |
| Statements: unreadable rows | `StatementRecord.unrecognisedRows[]` grouped by `csvImportRowClass(reason)`, each non-empty class starting as a collapsed summary naming its derived count (`aria-expanded`); expanding a summary reveals only that class's compact one-line rows (line number and translated reason), with the raw text behind its starts-closed disclosure; no count of either class is stored beside them (ADR-0045, ADR-0046) | stored record |
| Statements: entries attributed today | `useSourceEventCount` — the ledger entries whose `sourceId` is the account's, named apart from the record's own rows so ADR-0057's reassignment and ADR-0062's tombstone cannot contradict them | derived |
| Statements: no record | `Sources.statements.withoutRecord` when the account holds entries and no record, and `Sources.statements.empty` when it holds neither; a wallet renders no Statements panel, so neither reading, nor a wallet no-record line, exists for it | derived |
| Wallet panel: title | `Sources.walletPanel.title` — "At its addresses" — heading the wallet drawer's sole panel, which renders no tab list and no Statements panel | static copy |
| Wallet panel: per chain | for the external and internal chains alike: the chain name (`Sources.wallet.chains.*`), the found line (`Sources.wallet.row.found` with the depth walked — `walkedTo + 1`, 0 when null — as its address figure, the unspent outputs held and their sats), the coverage line (`Sources.wallet.coverage.chain` with the chain's boundary through `Sources.wallet.coverage.*` and the `Sources.wallet.coverage.asOf` age suffix only where that chain's stored coverage row carries `coveredAt`, never `Source.lastSyncedAt`). The outputs and sats are the stored summary's ADR-0101 totals read as stored; the panel re-derives nothing, reads no tombstone set and no `linkedEventId`, and nothing on it is a holdings or portfolio figure (ADR-0026, ADR-0084, ADR-0096, ADR-0101) | derived from chain state |
| Wallet panel: not scanned | `Sources.walletPanel.notScanned` when neither chain carries a stored walk (no stored address, `walkedTo` null and `coveredAt` null on both chains — the shape the row renders nothing for): the entries count still renders and no aggregate and no zero figure does. While the summary read has not settled (or has failed) the panel renders neither this reading nor any aggregate, so an unsettled wallet is never presented as unscanned or scanned (ADR-0078) | derived from chain state |
| Wallet panel: no outputs | `Sources.walletPanel.noOutputs` when a stored walk holds zero unspent outputs on both chains, beside the walked coverage; told apart from not-scanned by the stored walk, never by a zero (ADR-0084, ADR-0101) | derived from chain state |
| Wallet panel: lower bound | `Sources.wallet.scanStopped` beside the committed aggregates when the wallet is `active` with `lastError` set, or a chain reads `inconclusive`: the figures shown are the walk's committed rows, a lower bound rather than a claim the history is complete (ADR-0078) | derived from chain state |
| Wallet panel: undecided outputs | `Sources.wallet.row.undecided` with the ADR-0077 figure for this source (`useWalletUnlinkedOutputs`), rendered only when the count is above zero — never a zero, and absent when the derivation holds nothing for the source | derived |
| Wallet panel: UTXO list | beneath the pinned per-chain header block, in the panel's own scroll region (`wallet-utxo-list`): one row per stored output of the opened wallet with `spentByTxid` null (confirmed and mempool spends alike excluded; `linkedEventId` and tombstones never read, so an output whose receipt was deleted is listed) whose `addressId` joins to a stored address of that wallet — a row joining to no stored address is in neither the header totals nor the list, so the rows sum to the header's ADR-0101 totals by construction. Each row shows the full `txid:vout` as selectable text first, unlabelled, then three labelled values (`Sources.walletPanel.amount`, `.address` and `.blockTime` as muted small text above their values): `valueSats` through `formatSats` from `@/lib` beside the literal `sats` unit, the joined address's chain (`Sources.wallet.chains.*`) and `#index` combined on one line (for example "External chain #12") — never the full address string, `derivationPath` or descriptor, and no bare index-only line — and `blockTime` through `formatDate`, or `Sources.walletPanel.unconfirmed` when `blockTime` is null. Rows are ordered unconfirmed first, then block time descending, then `txid` ascending, then `vout` ascending (ADR-0026, ADR-0101, ADR-0054) | derived from chain state |
| Wallet panel: entries | the drawer's existing entries figure pinned above the panel, with its checking and failed readings (`Sources.statements.entriesChecking` / `entriesFailed`) unchanged, and only a settled count rendering a number | derived (`useSourceEventCount`) |
| Statements: read state | `Sources.statements.checking`, and `Sources.statements.failed` beside a retry, before the read settles; the key is `QUERY_KEYS.statements` and it is invalidated where its store changed (ADR-0054) | derived |
| Drawer tabs | `Sources.drawer.tabs` labelling a tab list of `Sources.drawer.statements` then `Sources.drawer.apiKey` for a `strike` source; a `coinbase` or `manual` source renders the Statements panel alone with no tab list and no unavailable placeholder, and a `wallet` source renders the wallet panel alone with no tab list. The default tab is Statements and no URL or query state is read or written | static copy |
| Api Key: state | `Sources.apiKeyTab.persisted`, `.sessionOnly` or `.none`, resolved per source by `useStrikeKeyPresence`: a stored-key row for the source first, then a session key for the source, then none (ADR-0085 §5). Presence reads stored ids and session membership only; the key value is never read, rendered, logged or cached (ADR-0047 §§5–6) | derived |
| Api Key: add | `Sources.apiKeyTab.add`, enabled only in the no-key state and disabled while a persisted or session key is present, when its wrapper carries the `Sources.apiKeyTab.addDisabled` explanatory tooltip and a `not-allowed` cursor (a key is already present for this source; remove it to add another); activating it in the no-key state reveals the bound Strike key form for this source — no account picker and no label field, with the `Sources.strikeKey.optIn` checkbox and privacy copy retained | derived |
| Api Key: remove | a disabled input holding one constant mask string — the same in the persisted and session-only states, derived from presence alone and never from the key value — beside a trash-icon button named and tooltip-labelled `Sources.apiKeyTab.delete` ("Delete API Key") as the sole delete affordance, opening `Sources.apiKeyTab.removeTitle` / `.removeDescription` with `.removeConfirm` / `.removeCancel` / `.removePending`; confirming forgets the persisted row and the session value for this source only and invalidates `QUERY_KEYS.strikeKeys.all` (ADR-0054), returning the tab to the no-key state. A failed persisted forget surfaces `Errors.storageWrite` through `StorageWriteError`, forgets no session value and does not invalidate as a success (ADR-0028) | derived |

A failed receipt write does not undo the import: the statement, its deposits and
the per-file report are saved, and the control reports its own refusal naming the
wallets whose receipts are missing. Re-submitting the statement is a duplicate
import rather than a repair, and the recovery is a later scan of the same wallet
(ADR-0028, ADR-0032).

Every refusal this control produces is true of what survived (ADR-0028). A
chosen file is read inside the window that can undo the account this submission
created, so a read that fails leaves no Sources row, keeps the shared
`Errors.storageWrite` message and frees the same label for the next attempt. A
failure that stored nothing is the only one that discards the row this
submission created; a row owning an event, a deposit this submission wrote or a
delivery stamp is kept and reported instead (ADR-0023 D3). A file is stored
whole or not at all. A refusal after part of the statement is stored names the
account and the files that landed beside the import report, and the account
keeps them: re-submitting them is a duplicate import rather than a repair, and
the recovery is the same intake targeting the account the selector offers
(ADR-0014). A submission that landed anything advances `Source.lastSyncedAt` to
its `now`, including the one refused because the stamp itself could not be
written, whose copy says nothing is left to import.

### Coinbase CSV export

The Coinbase transaction-history export is a second statements intake, built on
the same control as the Strike one (ADR-0035). Its rows are parsed by
`parseCoinbaseCsv`, merged by ADR-0014's identity and field ownership, and
followed by the same wallet receipt pass (ADR-0032, extended to this import).

| Element | Value | Source |
| --- | --- | --- |
| Field description | `Sources.intakes.coinbaseCsv.description` | static copy |
| Dropzone label, choose-files button | `Sources.coinbaseCsv.dropzone`, `.chooseFiles` | static copy |
| File input | real `<input type="file" multiple accept=".csv,text/csv">`, keyboard reachable | browser |
| Chosen files | name and UTF-8 contents — the contents are parsed into events (no deposits) | user input |
| File count | derived from the chosen names | derived |
| Import report: per file name | `CsvImportReport.fileName` | parser output |
| Import report: imported | `CsvImportReport.imported` — the merge's new events over the event log | derived |
| Import report: skipped | `CsvImportReport.skipped` — the rows the import did not take, for both reasons it counts: a row with an unfinished status, and a row whose event id a `deleted-events` tombstone holds, which a re-import passes over so a deleted entry stays deleted (ADR-0062) | parser output + merge result |
| Import report: updated | `CsvImportReport.updated` — the merge's count over stored events | derived |
| Import report: duplicated | `CsvImportReport.duplicated` — the merge's no-change count over the event log | derived |
| Import report: out of scope | `CsvImportReport.unrecognisedRows[]` filtered by `csvImportRowClass(reason)` — the rows holding no bitcoin (`unrecognisedAsset`), rendered as skipped under their own muted headline (ADR-0045, ADR-0046) | derived |
| Import report: unrecognised rows | `CsvImportReport.unrecognisedRows[]` — line, raw text, reason code; each entry is out of scope or not read, by its code | parser output |
| Import report: reason text | `CsvImportRowReason` translated via `Sources.report.reasons.*`, including `unrecognisedAsset` and `unrecognisedCurrency` | derived |
| Import report: summary line | one line above the per-file detail: `imported`, `updated` and `duplicated` summed over every `CsvImportReport`, plus the not-read rows of `unrecognisedRows[]` counted by `csvImportRowClass(reason)`; the out-of-scope rows are counted on the same line under their own muted figure and are never added into the figure that could not be read (ADR-0045, ADR-0046) | derived |
| Import report: per-file detail | collapsed by default behind one disclosure per `CsvImportReport.fileName`, which names the file (`aria-expanded`) and reveals that file's own counts and, per non-empty row class, a collapsed summary naming its derived count (`aria-expanded`); expanding a summary reveals only that class's compact one-line rows (line number and translated reason); `skipped` stays per file, so the summary does not carry it | derived |
| Import report: raw row | `CsvImportUnrecognisedRow.raw`, behind a disclosure that starts closed, under the compact row's line number and translated reason | parser output |
| Receipts write failure | `Sources.coinbaseCsv.receiptsError`, shown beside the import report when the statement and the per-file report were saved but the wallets' receipts were not | derived |
| Partial import refusal | `Sources.coinbaseCsv.partial`, shown beside the import report when some files were stored and a later write failed; it names the account, the files that landed and the names that did not, and its empty form says nothing is left to import | derived |

A Coinbase statements intake into an existing `coinbase` account adds no Sources
row. Its events are attributed to that account and `Source.lastSyncedAt`
advances to the submission's `now` after the import, even when every row was a
duplicate. The same refusal rules as the Strike intake apply: a failed receipt
write does not undo the import, and the control names the wallets whose
receipts are missing rather than the shared storage message (ADR-0028,
ADR-0032). A file that cannot be read leaves no account this submission
created, and a refusal after part of the export is stored keeps the account and
the files that landed and names the rest in `Sources.coinbaseCsv.partial`.

### Wallet descriptor

| Element | Value | Source |
| --- | --- | --- |
| Field description | `Sources.wallet.description` | static copy |
| Account type selector | a `fieldset` whose legend is "Account type" holding four native radios in `ACCOUNT_TYPES` order — `Sources.wallet.accountTypes.*` with `Sources.wallet.accountTypePrefixes.*`: `Native segwit (BIP84) · bc1q…`, `Nested segwit (BIP49) · 3…`, `Legacy (BIP44) · 1…`, `Taproot (BIP86) · bc1p…` — replacing the `Select`; all four derive (`p2wpkh`, `p2sh-p2wpkh`, `p2pkh`, `p2tr`), with taproot derived from a confirmed `xpub` (BIP86) | user input (the declaration) |
| Account type helper line | `Sources.wallet.accountTypeHelper` under the radio group, linked to the fieldset with `aria-describedby` so the group's accessible description is that line alone: tells the person to check the first characters of a receive address from the account | static copy |
| Account type prefix line | `Sources.wallet.accountTypePrefixLine` with the selected account type label and its `Sources.wallet.accountTypePrefixes.*` value (for example "Native segwit (BIP84) addresses start with bc1q…"); follows the group and is outside `aria-describedby` | dynamic copy |
| Account type reference | `Sources.wallet.accountTypeReferenceLabel` — "How do I know my account type?" — a closed-by-default `Disclosure` whose `aria-expanded` control opens a four-row table (address prefix · account type · Ledger Live account name: `bc1q…` Native segwit "Bitcoin"; `3…` Nested segwit "Bitcoin"; `1…` Legacy "Bitcoin Legacy"; `bc1p…` Taproot "Bitcoin Taproot") and `Sources.wallet.accountTypeReferenceNote` saying the key's own `xpub`/`zpub` label says nothing about the account type | static copy, user opens |
| Stored script type | the `scriptType` derived from the declaration (`p2wpkh`, `p2sh-p2wpkh`, `p2pkh` or `p2tr`) is saved on the wallet source and read back by every scan, sync and extension; a stored row written before the field defaults to `p2wpkh`. The backup carries it at format version 7 (ADR-0143, ADR-0144) | user input through the account type selector |
| Descriptor field | written once beside the script type; read back through `listWalletDescriptors` by the encrypted backup export (ADR-0020, ADR-0143), the intake guard, which refuses a second source over a stored account (ADR-0049), ADR-0036's election, which groups the sources that share one descriptor, and the receipts pass, run by both the wallet scan and a statement import, which supplies them to that election; and through `readWalletDescriptor` by the wallet scan, which derives the address chains on the device from the descriptor and stored script type (ADR-0026); never rendered, logged or cached | user input |
| Security statement | `Sources.wallet.security` | static copy |
| Malformed error | `Sources.wallet.malformed` | derived from core validation |
| Checksum error | `Sources.wallet.checksumMismatch` | derived |
| Account-level error | `Sources.wallet.notAccountLevel` | derived |
| Testnet error | `Sources.wallet.wrongNetwork` | derived |
| Duplicate descriptor refusal | `Sources.duplicateDescriptor` with the existing account's label, rendered at the descriptor field | derived (creation-time check) |
| Prefix mismatch | `Sources.wallet.prefixMismatch` with `DescriptorValidation.detectedPrefix` and the declared type | derived |
| xpub confirmation notice | `Sources.wallet.unconfirmedTitle`, `.unconfirmedBody`, with the declared account type label | static copy, shown when the failure is `unconfirmedPrefix` |
| xpub confirmation checkbox | `Sources.wallet.unconfirmedField` with the declared account type: consent to treat an `xpub` as that account type | user input |
| Scan progress | scanned / total addresses and percent | derived from `WalletScan.chains` |
| Per-chain scanned, used | `ChainScan.scannedAddresses`, `ChainScan.usedAddresses` | derived |
| UTXO count | `WalletScan.utxoCount` | derived |
| Boundary state | `ChainScan.boundaryState` and `ChainScan.gapLimit`, translated via `Sources.wallet.boundaryStates.*`: `complete`, `limitReachedBoundaryUsed` (which warns that addresses beyond the limit may hold funds), `limitReachedBoundaryUnused` and `inconclusive` (an address could not be read, or the chain's observed rows could not be saved on this device, so the walk stopped before it proved the gap and kept the rows it recorded; the panel's `Sources.wallet.boundaryStates.inconclusive` and the row's `Sources.wallet.lastErrorPartial` both name the two causes; ADR-0078) | derived |
| Failure state | `Source.lastError`, a failure code translated via `Sources.wallet.failure.*`. An `active` wallet row renders `Sources.wallet.lastErrorPartial`, which names the refusal and the lower bound in the row's status cell. A failed scan keeps `Sources.lastError` and its panel shows the failure alone; a run that committed rows shows its results instead, with `Sources.wallet.scanStopped` — "Some addresses could not be read, or the scan's rows could not be saved on this device · the scan kept what it recorded, so these totals are a lower bound" — in place of the `Sources.wallet.scanDone` headline and its `Sources.wallet.utxos` count (ADR-0078) | derived |
| Empty-account warning | `Sources.wallet.emptyScan`, saying the declared account type is probably wrong rather than naming one type, shown when a completed scan found no used address on either chain and both chains read `complete`: a chain that stopped at a limit or `inconclusive` leaves the wallet's emptiness unproven, so the warning stays away | derived from `ChainScan.usedAddresses` and `ChainScan.boundaryState` |
| Receipts write failure | `Sources.wallet.receiptsError`, shown beside the scan results when the wallet and its scan were saved but the receipts its outputs produce were not | derived |
| Undecided outputs | `Sources.wallet.row.undecided`, rendered in the wallet panel for an `active` wallet whose stored outputs include one the ledger never turned into an event, only while the count is above zero: the count and their summed sats (ADR-0077) | derived (`useWalletUnlinkedOutputs`) |

## Wallet row

**Found totals are the wallet panel's figures.** The wallet panel in the
source-details drawer reports, per chain, the depth walked and the stored
unspent `utxos` rows (`spentByTxid` null; a string `spentByTxid` excludes the
row whether the spend is confirmed or still a mempool spend) and their
`valueSats` sum, confirmed and unconfirmed alike. It reads no tombstone set
and no `linkedEventId`: an unspent output whose receipt a person deleted
still counts, and a spent output is excluded because it is spent (ADR-0101).
These are read from the wallet's chain state, which ADR-0026 makes the record
of how far the wallet was walked, and a later narrower scan merges into that
record rather than clearing it. They are never a holdings or portfolio
figure: holdings are recomputed from the ledger. A chain that reads
`inconclusive` leaves the totals a **lower bound** — the walk may hold more —
and the panel states that in `Sources.wallet.scanStopped`, while the row's
status cell keeps `Sources.wallet.lastErrorPartial`, rather than claiming
the wallet's history is complete (ADR-0078).

**Undecided outputs are the wallet panel's figure, not a completeness
claim.** In the wallet panel, an `active` wallet states how many of its
stored outputs the ledger never turned into an event and the sats they hold
(`Sources.wallet.row.undecided`, ADR-0077). The figure is the same derivation
Home's `walletUnlinkedOutput` warning reads, so the two surfaces cannot
disagree, and it renders only when the count is above zero: a wallet with
nothing undecided shows no figure, never a zero. It says nothing about
outputs the walk never stored — the boundary state above stays the figure
for how far the walk reached (ADR-0031, ADR-0038) — and it is absent for a
source that is not `active`, which is what makes a never-scanned, scanning
or failed wallet "unknown" rather than verified.

**Freshness is an age, not a timestamp.** A wallet row states the elapsed
duration between `Source.lastSyncedAt` and the clock through the
`Sources.wallet.row.age` messages — one ICU plural per unit, `minute`, `hour`
and `day`, chosen by the elapsed duration — and
`Sources.neverSynced` when the timestamp is `null`. Rendering the row reads no
chain endpoint and starts no scan, so an old reading stays old until **sync now**
is pressed.

**Sync now runs a scan of the stored wallet.** It selects the descriptor's
account type from the stored `scriptType`, defaulting a pre-field row to
`p2wpkh`, and the same stored type drives the extension. The source is stamped
`syncing` before the walk and the completion is stamped after it, so the row's
status cell shows `syncing` with `Sources.wallet.progress` for the whole walk. A scan the relay refuses temporarily pauses for the relay's own
`retryAfterMs` and continues; the pause is invisible in the outcome (ADR-0029).
Sync now stays offered in `active`, `syncing` and `error`, because a scan that
was interrupted or refused is recoverable without removing the wallet.

**A sync re-queries the refresh set, not the depth.** Its addresses are every
stored address that is used, every hole (an unused row below the highest used)
and the tail from the highest used plus one until twenty consecutive unused are
seen, even where that tail runs past the stored depth — the rows it adds become
the chain's new depth, so a shallow wallet's sync can prove its gap without a
press. Stored unused rows beyond that tail are not re-queried until a person
extends. A 600-deep wallet with twelve used addresses and no holes therefore
costs 32 history reads, not 600. The depth is read from the stored rows
(ADR-0026, ADR-0084) and never persisted on the source. Spends stay covered
either way: every stored utxo's outspend is re-read whatever the refresh set
holds. `lastSyncedAt` therefore keeps its meaning (§"Freshness is an age, not a
timestamp"): the instant the last run that committed rows stamped it. A run that
re-queried the whole refresh set stamps it as a reading of the stored activity; a
run an unanswered address — or a chain whose rows could not be saved — stopped
stamps it too, over the rows it did commit, and the wallet row states that lower
bound in `Sources.wallet.lastErrorPartial` (§"Found totals are the wallet panel's figures", ADR-0078).

**The extension press is offered for every chain that has not proven its gap.**
`offersExtension` reads the stored rows, not a boundary flag: the control is
offered whenever either chain has not proven its 20-address gap, at any depth and
however many presses came before it, so a chain that stopped before proving it
offers the control whichever address the stop landed on — a batch state, and
`inconclusive` whether an address went unread or the chain's own rows could not
be saved. No address count is read, and there is no limit at which the offer
ends. A walk whose stored rows prove the gap does not offer it (ADR-0031's
row-derived rule, ADR-0078, ADR-0084).

**An extension derives and queries only the batch past the stored depth.** It
walks `[depth, depth + 100)` per chain — 100 addresses per chain, seeded by the
stored tail so the 20-unused proof spans the batch boundary — and never
re-queries an already-walked index. There is no ceiling, so a person may press as
often as they like and each press commits the rows it walked; ADR-0026 makes the
observation a merge. Its answer is a statement of what it found, not the boundary
warning:

| Per chain | `ChainScan.boundaryState` | Statement |
| --- | --- | --- |
| The 20-address gap was proven | `complete` | `Sources.wallet.extension.complete` — no further address was in use |
| The batch ended on a used address | `limitReachedBoundaryUsed` | `Sources.wallet.extension.limitReachedBoundaryUsed` — further addresses were in use at the end of the batch |
| The batch ended on an unused address | `limitReachedBoundaryUnused` | `Sources.wallet.extension.limitReachedBoundaryUnused` — funds may still sit beyond it |
| An address could not be read, or the chain's rows could not be saved on this device | `inconclusive` | `Sources.wallet.extension.inconclusive` — the walk stopped there, so the addresses beyond it were not walked, and the rows it recorded are kept (ADR-0078) |

A page the walk already read can pay an address past the batch's last index, when
derivation already covers it; that is a fact, not a probability, so the chain's
answer states `Sources.wallet.extension.observedBeyond` — a transaction we saw
pays an address beyond the range this walk covered — in place of the boundary
line above, and nothing stores it. The answer also states, per chain, the depth
walked (`Sources.wallet.extension.walkedTo`), whether an address beyond the
previous range was in use
(`Sources.wallet.extension.beyondPreviousUsed`/`.beyondPreviousUnused`), and the
addresses scanned, outputs found and receipts written
(`Sources.wallet.extension.counts`). The answer is transient: nothing persists it
on the source, and a reload no longer shows it.

**Coverage and freshness are separate claims.** In the wallet panel, per
chain, the depth walked and the boundary are stated
(`Sources.wallet.coverage.chain`, with the chain's own
`Sources.wallet.coverage.complete`/`.limitReachedBoundaryUsed`/`.limitReachedBoundaryUnused`
statement) beside the instant the last walk that covered that range ran
(`Sources.wallet.coverage.asOf` — "range covered {age}", `{age}` in the
row's minute/hour/day form). The walk is a press, the intake scan that first covers
`[0, 20)`, or the first sync after a restore: any walk that grows a chain past
its stored depth dates the claim, and nothing claims a press that did not happen.
The claim is a stored `coverage` row per wallet and chain,
so it survives a reload, is separate from `Source.lastSyncedAt` and the row's
last-synced cell, and a restore clears it because it is chain state (ADR-0026,
ADR-0021). A chain whose walk proves its gap keeps its row and its instant; it
simply offers no press. The row's write is best-effort: a scan whose coverage
write is refused still commits its address rows and answers with its extension
answer, and the row keeps the previous instant it held (ADR-0084).

**A wallet exists only once its scan is recorded.** The row is written `syncing`
before the walk and stamped when it ends. When the completion cannot be stamped,
the intake discards the wallet — its chain state and its row — and reports a
storage refusal, so no source is left `syncing` with a `null` `lastSyncedAt` and
the label is free for a retry.

**A stored output records what became of it.** Besides what the wallet still
holds, each stored `utxos` row carries the outpoint's observed spend — the
spending `txid`, the block height and time it was spent in (epoch milliseconds;
`0` is a real value, never a sentinel) and the spending transaction's fee in sats
(`spentFeeSats`). An absent or `null` value is *unobserved*, never "unspent": a
row written before this existed and a row the upstream said nothing about are the
same state, and neither reads as a claim. The wallet panel's
found totals rely on that reading: they count the rows the chain has not
marked spent (`spentByTxid` null), not rows verified unspent. An unconfirmed spend sets the txid with
both block fields `null` and writes no ledger event until a later scan sees it
confirmed. A recorded spend is monotone — a later write carrying `null` never
erases it — because `observeUtxo` writes no clear for a recorded spend. Deleting
the outflow in Activity leaves that row as it is, and the next wallet pass writes
nothing for it, because the deletion left a `deleted-events` tombstone the pass
reads before it computes the outflow (ADR-0036, ADR-0062).
Sync now reads these per stored output after the walk: one outspend read per
output not yet seen spent, paced across relay windows, and one transaction read
per distinct spending transaction whose rows carry no fee. That is what lets the
wallet row's ledger entries include a movement out.

**A failed receipt write does not discard a wallet.** Once the scan is recorded
the wallet exists, so a receipt write that fails after the stamp reports its own
refusal — `Sources.wallet.receiptsError`, beside the scan results — rather than
the storage refusal, which says nothing was saved and invites a retry the
label's uniqueness then refuses. The wallet stays listed with its chain state;
what is missing is its entries in the ledger.

## Reconciliation dialog

Opened from a `strike` row's reconcile action, it renders the record the last
check left and asks the host for nothing; only its action runs a check (ADR-0085).
A visit states what changed by comparing the record's host entries with the
deposit rows as they stand, never by a second call.

| Element | Value | Source |
| --- | --- | --- |
| Title, description | `Sources.reconcile.title` with `Source.label`, `.description` | static copy |
| Check button | `Sources.reconcile.run`, or `.runAgain` once a check has run | static copy |
| Checking state | `Sources.reconcile.checking` while the two reads are in flight | derived |
| Reading the record | `Sources.reconcile.checkingRecord`, while the stored record is read from the device | derived (the record read has not settled) |
| Record read failed | `Sources.reconcile.recordFailed`, when the stored record's read refuses — its copy names the read, not a write | derived from the read |
| Never checked | `Sources.reconcile.neverChecked`, when the store holds no row for the account — the first visit, and the first after a restore (ADR-0021, ADR-0085) | fetched, empty |
| No key | `Sources.reconcile.noKey`, when neither a stored nor a session key exists; no request is made | fetched, empty |
| Refused | `Sources.reconcile.refused`, on a `401`; one string for a wrong key and an expired one | derived from the host's status |
| Rate limited | `Sources.reconcile.rateLimited`, on a `429` | derived from the host's status |
| Unreachable | `Sources.reconcile.unreachable`, on a rejected request, a DNS or TLS failure, a CORS refusal | derived from the transport |
| Unusable answer | `Sources.reconcile.unusableAnswer`, on a `200` whose body fails either schema, a `BTC` row present and unusable, or a status other than `200`, `401` and `429` | derived from the host's answer |
| Not stored | `Sources.reconcile.notStored`, beside the answer, when the record write failed; the action retries | derived from the write (ADR-0028) |
| Check failed | `Sources.reconcile.checkFailed`, when the check's own promise rejects instead of answering | derived from the mutation |
| Checked at | record `checkedAt`, formatted through `@/lib`'s `Intl` helper | fetched |
| Trading figure | record `currentSats` — the host's `current`, named as the figure compared | fetched |
| Stack total | the sum of record `stacks[].sats`, derived at render (ADR-0046) | derived |
| Each Stack | `Sources.reconcile.stackLine` with `stacks[].name` as user text and `stacks[].sats` | fetched |
| This ledger | record `ledgerSats` | fetched |
| Strike holds | `currentSats` plus the Stack total, derived at render | derived |
| Match | `Sources.reconcile.match` when the difference is zero | derived |
| Difference | `Sources.reconcile.difference` or `.differenceNegative` with the absolute figure and which side holds more | derived |
| Explanatory figures | `Sources.reconcile.explain.*` for record `pendingSats`, `reservedSats`, `outgoingSats`, `availableSats`, rendered only when the difference is not zero | fetched |
| Deposit lines | one per record `exchangeDeposits` entry, the host's `amount` formatted through `@/lib`'s `Intl` helper in the entry's own currency: `.deposits.matched`, `.notImported`, `.amountDiffers` with the stored figure formatted the same way, `.currencyDiffers` with the stored currency code | fetched + derived (ADR-0046) |
| No deposits | `Sources.reconcile.deposits.none` when the record holds no completed deposit | fetched, empty |

## Remove-source confirm

The dialog recomputes, when it opens, the number of events whose `sourceId`
equals the source's `id` (never by label).

| Element | Value | Source |
| --- | --- | --- |
| Title | `Sources.removeTitle` with `Source.label` | derived |
| Description, checking | `Sources.removeChecking` — says the account's holdings are being checked | derived (the ledger read has not settled since the dialog opened, or is fetching) |
| Description, read failed | `Sources.removeCountFailed` — names the failed check, so no removal is offered | derived (the ledger read settled in error) |
| Description, positive count | `Sources.removeDescription` — refuses the removal, naming the count, saying the ledger keeps those entries with the user's notes and pairings, and naming both remedies: delete them in Activity, or move them to another account there | derived (`events.sourceId === source.id`) |
| Description, zero count | `Sources.removeAllowedDescriptionKeyed` when the source is a `strike` source that holds a stored key, stating removal forgets "the key stored for it on this device"; `Sources.removeAllowedDescription` otherwise, naming no key — a `coinbase`, `wallet` or `manual` source never mentions a key, even if a stray key row exists for its id, and neither does a keyless `strike` source | derived |
| Revocation reminder | `Sources.removeRevoke`, shown iff the source is a `strike` source that holds a stored key, stating the key is revoked at the exchange side and removing it here does not revoke it; no non-Strike or keyless source shows it | derived (key records) |
| Retry | `Sources.retry`, shown only while the read has failed; it re-runs the same read | derived |
| Confirm | `Sources.removeConfirm`, rendered only at zero count and calling `removeSource`, which also forgets the key, deletes the account's statement records (ADR-0075) and its wallet's chain state (ADR-0026) | derived |
| Cancel | `Sources.removeCancel` | static copy |

The description is exactly one of three states, and the order between them is the
rule: a read that has not settled since the dialog opened or is fetching is
checking, a read that settled in error is failed, and only a read that succeeded
and is not fetching is settled. Checking renders no count, and failed renders no
count even when an earlier open cached one — the dialog never acts on a count it
did not read itself. Confirm exists in the settled-zero state alone; cancel exists
in all three, and the revocation reminder follows the stored key rather than the
state.

Only a zero count removes the source, its stored key, its statement records and
its wallet's chain state. An account that owns
entries cannot be removed by the dialog itself: removal stays a storage operation
with no cascade and no event write. The remedy is Activity's per-entry delete or
reassign action (ADR-0057), after which the count falls to zero and the dialog
offers its confirm. Nothing this code writes leaves an event resolving to a
missing source, and an export/restore round trip cannot carry one (ADR-0023).

## `Source` fields this screen renders

| Field | Meaning |
| --- | --- |
| `kind` | The account's intake model: `strike`, `coinbase`, `wallet` or `manual`. An import never changes it. A stored legacy value (`strike-api`, `strike-csv`) is normalised to `strike` at the read projection only (ADR-0023). |
| `label` | The account name the user supplied, stored trimmed, unique at creation. An import into an existing account never changes it. |
| `lastSyncedAt` | The last time data arrived from this source. `null` at creation; a statements submission's `now` after its import (even all-duplicate); a completed wallet scan's completion time. Never `createdAt`, never backwards. `null` renders `Sources.neverSynced`. |
| `status`, `lastError` | Unchanged by an import; an unreadable row is reported per file, not persisted here. |

## Contract additions this screen forced

New in `packages/core/src/contract/index.ts`, with the confidence each deserves.

| Addition | Why | Confidence |
| --- | --- | --- |
| `CsvImportReport`, `CsvImportUnrecognisedRow`, `CsvImportRowReason`, `CsvImportRowClass` | The report is the only way a user learns a file imported partially. Unrecognised rows are deliberately **not** `LedgerEvent`s: a row that could not be read has no place in the event taxonomy, and a row holding no bitcoin is one of them, reported as skipped (ADR-0045). | Counts are solid (#30 requires them). The `CsvImportRowReason` set is a **guess** — #30 owns the parser and should confirm or replace it. |
| `ACCOUNT_TYPES`, `AccountType`, `SUPPORTED_ACCOUNT_TYPES`, `SupportedAccountType`, `ACCOUNT_TYPE_SCRIPT_TYPES`, `SCRIPT_TYPES`, `ScriptType` | The account type is a **user declaration**, not something the key carries. It decides which script type is derived, and it is the only way to tell a native segwit account from a nested segwit, legacy or taproot one. | The four types are BIP44/49/84/86 fact. Native segwit (`p2wpkh`), nested segwit (`p2sh-p2wpkh`), legacy (`p2pkh`) and taproot (`p2tr`) all derive. |
| `DescriptorIntake`, `DescriptorValidationReason` (malformed, checksumMismatch, wrongNetwork, notAccountLevel, prefixMismatch, unconfirmedPrefix) | A boolean cannot produce the readable error #40 requires, and each refusal needs different words. `unconfirmedPrefix` is the case where the key is probably fine and the *label* is what is wrong. `checksumMismatch` and `notAccountLevel` are the two ways the key itself is unusable before the label is even read. | **Design decision, see below.** |
| `DescriptorValidation` valid branch (`prefix`, `accountType`, `scriptType`) | Carries the declaration as `accountType: SupportedAccountType` and the matching `scriptType: ScriptType` into the stored wallet source and backup. Not rendered by any element today. | Design decision. |
| `ChainScan.usedAddresses`, `ChainScan.boundaryState`, `ChainScan.gapLimit` | Without them the screen cannot report progress or say which of the four boundaries ended each chain's walk. | **Settled by #179 and #184.** `CHAIN_BOUNDARY_STATES` replaces the `gapLimitReached`/`scanComplete` booleans and gains `inconclusive` (ADR-0078); `boundaryState` is `null` while the scan runs and after a failure. |
| `WalletScan`, `WalletScanStatus`, `Wallet.scan` (replacing `Wallet.chains`) | Progress, per-chain results and the UTXO count belong to one observable object, so the add flow can render progress from the same shape the entity stores. | **Settled by #179 and #184**, as above. |
| `Wallet.descriptor` kept out of the list read | §5.4 lists a descriptor as a credential, so the list returns `Source[]` and never `Wallet[]`. The descriptor goes in and is read back through `listWalletDescriptors` by the encrypted backup export (ADR-0020), the intake guard, which refuses a second source over a stored account (ADR-0049), ADR-0036's election, which groups the sources that share one descriptor, and the receipts pass, run by both the wallet scan and a statement import, which supplies them to that election; and through `readWalletDescriptor` by the wallet scan, which derives the address chains on the device (ADR-0026). | Design decision, not a guess. |

## Decision changed by a design finding

Building the screen turned up something neither #33 nor #40 anticipated, which is
what #34's "list of unknowns" is for.

**Ledger Live exports an `xpub` for a native segwit account.** An `xpub` and a
`zpub` are the same key — only the four SLIP-132 version bytes differ — so that
`xpub` is not the wrong key. It is the right key with a legacy label. Refusing
it, as #33 and #40 both specified, would have made the product unusable for the
self-custody users it is aimed at.

But a key cannot be accepted on that basis alone either, because **the account
type is not recoverable from the string**: a BIP32 account key sits at depth 3
and records the account index, not the purpose level, so `m/44'/0'/0'`,
`m/49'/0'/0'`, `m/84'/0'/0'` and `m/86'/0'/0'` all serialise to identically
shaped keys. Ledger Live's `xpub` can therefore be a native segwit account (fine),
a legacy or taproot account (each of which would derive the wrong
addresses).

So the rule became: **the user declares the account type, and the declaration
carries the meaning.**

| Pasted prefix | Declared account | Outcome |
| --- | --- | --- |
| `zpub` | native segwit | accepted, derives `p2wpkh` |
| `zpub` | nested segwit, legacy or taproot | `prefixMismatch` |
| `ypub` | nested segwit | accepted, derives `p2sh-p2wpkh` |
| `ypub` | native segwit, legacy or taproot | `prefixMismatch` |
| `xpub` | native segwit, nested segwit, legacy or taproot | accepted only after explicit confirmation naming the declared type, derives its script type (BIP86 `p2tr` for taproot) |
| any testnet prefix | any | `wrongNetwork` |
| valid key whose depth is not 3 | any | `notAccountLevel` |
| corrupted base58check | any | `checksumMismatch` |
| unknown prefix, bad shape | any | `malformed` |

Three follow-ups this creates:

- **#33's acceptance criterion "a mismatched descriptor prefix is rejected" and
  #40's "a wrong descriptor prefix is rejected with a readable error" both need
  rewording**, because as written they mandate the behaviour that breaks Ledger.
  The intent — never silently derive wrong addresses — is preserved; the
  mechanism is a declaration plus confirmation instead of a hard refusal.
- **Depth 3 is now enforced**, because it is what makes a key an account key:
  the purpose level sits above it and the address branches below it, so a master
  or chain key would derive a different address set. Decoding the serialized key
  exposes the depth byte, so anything else is refused as `notAccountLevel`.
- **The residual risk is a wrong declaration**, which is now covered by the
  empty-account warning: a completed scan that proves a 20-address gap on both
  chains and finds no used address on either is surfaced, so a legacy account
  confirmed as native segwit (or any other mismatch among the supported types,
  taproot included) produces a visible warning rather than a silently empty
  portfolio.

## Unknowns

- **Resolved — the Strike key persists only on opt-in, in its own table.** #96
  stores it on this device at the user's choice, in the `strike-keys` store
  keyed by the source id, read only at the call site and never through a list
  (#90). It is plaintext in IndexedDB; only the exported `.satbasis` backup is
  encrypted (#31). The opt-in is reversible from Settings and delete-all clears
  it.
- **Resolved — the import report does not survive navigation, its facts do.**
  The report itself stays component state, discarded when the dialog closes. What
  outlives it is the statement record: a file that landed, its period, and the
  rows it could not read with their line and reason, read from the `statements`
  store on the Sources screen (ADR-0075, #162).
- **Resolved — `Source.lastError` is a failure code.** #184 stores one of
  `SCAN_FAILURE_CODES` (the relay's ten refusal codes — now including
  `CHAIN_UPSTREAM_UNREACHABLE`, the relay's own failed hop to the chain service
  (ADR-0058), and `CHAIN_TRANSACTION_NOT_FOUND`, mapped only from the
  transaction read's `404` — plus
  `CHAIN_RELAY_UNREACHABLE`, `CHAIN_QUERY_FAILED` and
  `CHAIN_STATE_WRITE_FAILED`), never prose, never `Error.message`. The screen
  translates a known code through `Sources.wallet.failure.*` and falls back to
  the stored string, which is what a legacy row's prose gets.
- **Resolved — a checksum failure is now told apart from a malformed string.**
  This was the open question left by the pass above, and the answer turned out
  to rest on a misreading of §5.1. That rule forbids importing `apps/*`, `dexie`
  and platform built-ins; it does not forbid libraries. `@noble/hashes` and
  `@scure/base` are pure JavaScript, depend on nothing themselves, and run on a
  browser, on Node and on a future mobile runtime that has no WebCrypto — which
  is the property that actually matters for `packages/core`. The validator
  decodes base58check, verifies the double-SHA256 checksum and requires depth 3,
  so a Ledger `xpub` retyped as a `zpub` is refused as corrupt at intake rather
  than failing later at derivation.
- **Is a declaration the right long-term mechanism?** It is the only signal that
  exists, but it puts the risk on the user. Reading the account's own metadata
  (BIP380 descriptors, or the wallet's export format, which do carry the script
  type) would remove the guess. Flagged for #33.
- **Resolved — all four account types derive.** Nested segwit (`ypub`/`xpub`,
  BIP49) derives `p2sh-p2wpkh`, legacy (`xpub`, BIP44) derives `p2pkh`, and
  taproot (confirmed `xpub`, BIP86) derives `p2tr`; no declared account type is
  refused as unsupported.
- **Resolved — the declared script type is stored.** The wallet source stores
  `scriptType` beside its descriptor (absent reads as `p2wpkh`), and the backup
  carries it at format version 7 so a restored legacy, nested segwit or taproot
  wallet derives the same addresses (ADR-0143, ADR-0144).
- **One entry per account.** A wallet that exports several account keys produces
  several `Source`s, each added separately. Whether the flow should ask for the
  account once and fan out is unspecified.
- **Does the source list need pagination?** §4.3 mandates cursor pagination for
  the ledger feed; the source list is not paginated. Flagged for #43.
- **`Source.status` has no `validating`.** The window between paste and scan
  start is local component state, deliberately not a contract value, so that UI
  state does not leak into the domain.

## Removal candidates — fields no element renders

- `Source.createdAt`, `Source.updatedAt` (`SyncMetadata`) — nothing on this screen
  shows them. The activity screen does not either.
- `Wallet.scriptType` — not rendered, but retained by domain consumers: the
  wallet scan reads it back to select the account type, and the backup carries
  it (ADR-0143, ADR-0144).
- `Wallet.descriptor` — never rendered; read back through `listWalletDescriptors`
  by the encrypted backup export (ADR-0020), the intake guard, which refuses a
  second source over a stored account (ADR-0049), ADR-0036's election, which
  groups the sources that share one descriptor, and the receipts pass, run by
  both the wallet scan and a statement import, which supplies them to that
  election; and through `readWalletDescriptor` by the wallet scan, which derives
  the address chains on the device (ADR-0026).
- `DescriptorValidation`'s valid branch (`prefix`, `accountType`, `scriptType`) —
  carried into `Wallet`, not shown.

## Secret handling

Summarised here because #43 and #31 both need it:

- The Strike key lives in component state, and then in module scope for the rest
  of the session, and is never a query key, a query payload or a mutation
  variable — so it cannot reach the TanStack caches, which outlive the form and
  are readable by unrelated code. When the user opts in it is also written to the
  `strike-keys` store, keyed by the source id and read only through
  `readStrikeKey`; when the opt-in is off nothing is persisted, and the session
  value is what a check falls back to. A stored key leaves the browser only
  inside the exported `.satbasis` file, whose payload carries it in the
  passphrase-encrypted ciphertext (ADR-0020), and as the `Authorization` header
  of the two reads a reconciliation makes against Strike (ADR-0085).
- The descriptor follows the same rule. No list read returns it; the reads that
  do are `SourceRepository.listWalletDescriptors`, which the encrypted backup
  export uses to include it in the file (ADR-0020), the intake guard uses to
  refuse a second source over a stored account (ADR-0049), ADR-0036's election
  uses to group the sources that share one descriptor, and the receipts pass,
  run by both the wallet scan and a statement import, uses to supply them to
  that election; and `SourceRepository.readWalletDescriptor`, which the wallet
  scan uses to derive the address chains on the device (ADR-0026).
- Add-flow functions are returned from a hook and take the credential as an
  argument, so no credential is ever a cache entry.
- Both flows are covered by assertions that the value is absent from the DOM,
  from every console sink, and from the query and mutation caches.
