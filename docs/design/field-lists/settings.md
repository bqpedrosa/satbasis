# Field list — Settings

Per-screen field list for `apps/web/src/app/(app)/settings`, required by #41 and
consumed by #43 ("Consolidate the API contract and field list").

Value sources are named using #34's vocabulary: **event log**, **derived**,
**fetched**, **cached**, **user input**.

## Scope of this pass

#41 builds the screen against local state and in-memory stores, not a real
repository. Four consequences worth carrying into #43:

- **Preferences are local, not HTTP.** Currency and backup age live in
  `localStorage` (`apps/web/src/lib/preferences-store.ts`) and are read through
  `usePreferences`. Locale is different: the server has to know it to pick the
  message bundle, so it is carried in a `NEXT_LOCALE` cookie read by
  `getRequestConfig` and validated against `LOCALES` in `apps/web/src/i18n/config.ts`.
- **The list of locales is shipped code, not data.** `LOCALES` holds `["en"]`.
  Adding a language stays a file change: drop `messages/<locale>.json`, add the
  code to `LOCALES`, and the selector grows by one option.
- **Export and restore are wired.** Export asks for a passphrase, encrypts the
  local stores into a `.satbasis` v1 file and downloads it (legacy `.zksats` files still restore), and a successful
  export sets `lastBackupAt`, so the card reports an honest age. Restore takes
  the file and its passphrase, validates the whole payload in memory, exports
  the current data automatically, replaces every store in one transaction and
  reports the file's own export time as the backup age. The format is
  [ADR-0020](../adr/0020-zksats-v1-backup-format.md); the swap and the ordering
  are [ADR-0021](../adr/0021-restore-replaces-local-state.md).
- **Delete-all runs one registry of clearers.** `clearLocalData`
  (`apps/web/src/lib/local-data.ts`) runs one registry of clearers in order:
  the preference reset (currency and backup age), the locale cookie, the Dexie
  `events` ledger, its transfer groups and its `deleted-events` tombstones
  ([ADR-0062](../adr/0062-a-deleted-entry-leaves-a-tombstone-the-producers-read.md))
  through `ledgerRepository.clear`, the Dexie `deposits` rows a Strike
  statement's import wrote through `clearDeposits`, the sources, the stored
  exchange keys (#95, #96), the statement records
  ([ADR-0075](../adr/0075-a-statement-record-is-carried-not-derived.md)), the
  derived chain state
  ([ADR-0026](../adr/0026-chain-state-is-derived.md)), the cached price series
  through `clearPriceSeries`, the cached FX series through `clearFxSeries`, the
  Strike reconciliation records
  ([ADR-0085](../adr/0085-a-strike-account-is-reconciled-from-the-browser.md)),
  and the persistence-request flag, so the next write asks the browser again
  (#100). A completed clear also returns the theme to
  `system` and clears the TanStack Query cache. The composition root registers the
  store clearers through `registerLocalDataClearer`, each with its id, so §8.3.2 is
  kept and the ledger seam is in one place. The deletions survive a full page
  reload; `mocks/ledger-store.ts` resets the same Dexie ledger for the test
  composition and is not a store of its own. The registry holds those twelve
  clearers.

## Screen

| Element | Value | Source |
| --- | --- | --- |
| Page title | `Shell.nav.settings` | static copy |
| Page description | `Settings.description` | static copy |
| Section: preferences | `Settings.preferences.title`, `.description` | static copy |
| Display currency | `SUPPORTED_CURRENCIES` (`USD`, `EUR`), labelled via `Settings.preferences.currencies.*` | static list, user input |
| Language | `LOCALES`, labelled via `Settings.preferences.locales.*` | static list, user input |
| Theme | `system`, `light`, `dark`, labelled via `Settings.preferences.themes.*` | static list, user input |
| Per-field help | `Settings.preferences.currencyHelp` (used by the price card and chart while the portfolio stays in the ledger's currency), `Settings.preferences.localeHelp` (`English is the only language available.`); Theme has no help line (`Settings.preferences.themeHelp` is removed) | static copy |

### Deployment (read-only)

Rendered inside the collapsed Advanced / technical details disclosure, with no
editable fields. None of these is editable here; the browser cannot reach a node
directly and issues no relay request for this card (`README.md`,
`CONTRIBUTING.md` §5.4, #33, #734).

| Element | Value | Source |
| --- | --- | --- |
| Section title, description | `Settings.deployment.title`, `.description` | static copy |
| Relay endpoint | `Settings.deployment.relayValue` (`/api` on this origin) | static copy |
| Node endpoint | `Settings.deployment.nodeValue` (`mempool.space` unless `CHAIN_UPSTREAM_BASE_URL` is set) | static copy |
| Price provider | `Settings.deployment.priceProviderValue` (`mempool.space` unless `PRICE_PROVIDER_BASE_URL` is set) | static copy |
| FX provider | `Settings.deployment.fxProviderValue` (Frankfurter unless `FX_PROVIDER_BASE_URL` is set) | static copy |
| Explanation | `Settings.deployment.note` | static copy |

### Backup

| Element | Value | Source |
| --- | --- | --- |
| Section title, description | `Settings.backup.title`, `.description` | static copy |
| Last backup age | `lastBackupAt`; `null` renders `Settings.backup.never`, otherwise `Settings.backup.age` with the day count | user input / derived |
| Last backup date | `lastBackupAt` formatted with the active locale | derived |
| Export, restore buttons | `Settings.backup.export`, `.restore` | static copy |
| Export dialog: title, description | `Settings.backup.exportTitle`, `.exportDescription` | static copy |
| Passphrase, confirmation fields | entered by the user, `type="password"`, never rendered, logged or cached beyond the dialog | user input |
| Mismatch message | `Settings.backup.mismatch`, shown when the confirmation differs | derived |
| Failure message | `Settings.backup.error`, or `Settings.backup.exportErrorInsecureContext` when WebCrypto is unavailable on an insecure origin and the backup cannot be encrypted; nothing is downloaded and `lastBackupAt` is unchanged | derived |
| Encryption notice | `Settings.backup.notEncrypted` is the single caveat sentence: `Data in this browser is not encrypted, and the browser may clear it; the file you export is what keeps your ledger.` | static copy |
| Not-recoverable note | `Settings.backup.notRecoverable` | static copy |
| Cancel, export | `Settings.backup.cancel`, `.exportConfirm` | static copy |
| Restore dialog: title, description | `Settings.backup.restoreTitle`, `.restoreDescription` | static copy |
| Backup file field | `<input type="file" accept=".satbasis,.zksats">`, labelled `Settings.backup.restoreFileLabel`, operable from the keyboard | user input |
| Restore passphrase field | entered by the user, `type="password"`, never rendered, logged or cached beyond the dialog | user input |
| Replacement notice | `Settings.backup.restoreDescription` says the file replaces the local stores | static copy |
| Safety-export notice | `Settings.backup.restoreDescription` says the current data is exported to a new file first; `Settings.backup.restoreSafety` says that file is encrypted with the passphrase just entered, so one passphrase opens both and a forgotten one loses both | static copy |
| Restore failure message | `Settings.backup.restoreErrorCorrupt`, `.restoreErrorVersion`, `.restoreErrorUnreadable`, `.restoreErrorInsecureContext` or `.restoreErrorFailed`, chosen by the failure reason; `insecure-context` names the HTTPS/localhost requirement and says nothing was changed | derived |
| Cancel, restore | `Settings.backup.cancel`, `.restoreConfirm` | static copy |

### Stored exchange key

The read-only Strike key is durable only when the user opted in on the
add-source flow (#96). This control forgets it without touching the source.

| Element | Value | Source |
| --- | --- | --- |
| Section title, description | `Settings.strikeKey.title`, `.description` | static copy |
| Forget button | `Settings.strikeKey.action` | static copy |
| Visibility | rendered only when at least one stored Strike key exists — a read of the `strike-keys` ids, never of a source kind | derived (`listStrikeKeySourceIds`) |
| Forgetting | deletes the `strike-keys` row for each source that holds one, without reading any credential | derived |
| Confirm title, description | `Settings.strikeKey.confirmTitle`, `.confirmDescription` | static copy |
| Confirm, cancel | `Settings.strikeKey.confirmAction`, `.confirmCancel` | static copy |
| Pending confirm | `Settings.strikeKey.confirmPending` replaces `Settings.strikeKey.confirmAction` on the confirm for the whole forget: from the activation until every stored row is deleted and the `strikeKeys.all` invalidation it awaits has settled | static copy |

### Deleted entries

The read-only list renders every tombstone stored in `deleted-events` under the
Settings screen, inside the collapsed Advanced / technical details disclosure
after Deployment, with no restore control and unchanged behavior (ADR-0128).

| Element | Value | Source |
| --- | --- | --- |
| Section title, description | `Settings.deletedEntries.title`, `.description` | static copy |
| Empty state | `Settings.deletedEntries.empty` when no tombstone is stored | derived (`deleted-events` store) |
| Error state | `Settings.deletedEntries.error` when the tombstones cannot be read | derived |
| Row count | one row per stored tombstone, ordered `deletedAt` descending with `id` ascending as tie-break | derived (`listDeletedEvents`) |
| Deletion date | tombstone `deletedAt` formatted through `formatDate` from `@/lib` | derived |
| Entry date | tombstone `occurredAt` formatted through `formatDate` from `@/lib`, or `Settings.deletedEntries.unrecorded` when absent | derived |
| Entry type | tombstone `type` translated through `Activity.types.*`, never raw enum text, or `Settings.deletedEntries.unrecorded` when absent | derived |
| Amount | tombstone `sats` formatted with `formatSats` from `@/lib` followed by the literal ` sats`, or `Settings.deletedEntries.unrecorded` when absent — never `0 sats` for a legacy row | derived |
| Source | tombstone `sourceLabel`, or `Settings.deletedEntries.notProvided` when `null` or absent | derived |
| Description | tombstone `description`, or `Settings.deletedEntries.notProvided` when `null` or absent | derived |
| Read-only surface | renders no restore or un-delete button, input or action and writes nothing to any store | internal |
| Updates | a landed delete adds its row and a landed undo removes it through `ledger` invalidation; a landed delete-all empties the list; a landed restore replaces it with the restored file's tombstones, legacy rows included | derived |

### Delete all local data

| Element | Value | Source |
| --- | --- | --- |
| Section title, description | `Settings.danger.title`, `.description` | static copy |
| Action button | `Settings.danger.action` | static copy |
| Confirm title, description | `Settings.danger.confirmTitle`, `.confirmDescription` | static copy |
| Confirm, cancel | `Settings.danger.confirmAction`, `.confirmCancel` | static copy |
| Pending confirm | `Settings.danger.confirmPending` replaces `Settings.danger.confirmAction` on the confirm while the deletion runs | static copy |
| Deletion | runs `clearLocalData`'s clearers in order: the preference reset (currency and backup age), the locale cookie, the Dexie `events` ledger, its transfer groups and its `deleted-events` tombstones, the Dexie `deposits` rows a Strike statement's import wrote through `clearDeposits`, the sources, the stored exchange keys, the statement records ([ADR-0075](../adr/0075-a-statement-record-is-carried-not-derived.md)), the derived chain state ([ADR-0026](../adr/0026-chain-state-is-derived.md)), the cached price series, the cached FX series, the Strike reconciliation records ([ADR-0085](../adr/0085-a-strike-account-is-reconciled-from-the-browser.md)) and the persistence-request flag; a completed clear also returns the theme to `system` and clears the query cache, while a refusal drops the cache of the stores it emptied and leaves the rest ([ADR-0054](../adr/0054-a-query-is-invalidated-when-the-store-it-reads-changed.md)) | derived |
| Partial-clear message | `Settings.danger.partial` with one `{removed}` placeholder, shown when the clear refused after completing a clearer | static copy |
| Parts named as removed | the `Settings.danger.removed.*` labels of the parts the report names, joined with `Intl.ListFormat`: `preferences`, `locale`, `ledger`, `deposits`, `sources`, `statements`, `strikeKeys`, `chainState`, `prices`, `fxSeries`, `reconciliations`, `persistence` | derived (`LocalDataClearError.removed`) |
| Refusal with nothing removed | `Errors.storageWrite`, the shared message, shown only when the report is empty or absent | static copy |

### Your data & privacy

Copy mirrors `README.md` and `CONTRIBUTING.md` §5.4 and must stay in step with
both. The card carries the privacy statement and the legal disclaimer once, in
small muted text.

| Element | Value | Source |
| --- | --- | --- |
| Card test id | `data-testid="settings-privacy"` | static markup |
| Section title, description | `Settings.privacy.title` (`Your data & privacy`), `Settings.privacy.description` (`What leaves this device and what stays on it.`) | static copy |
| Statement paragraph | `Settings.privacy.statement` at `data-testid="settings-privacy-statement"`: the app talks only to the relay at this address, which can see which addresses are queried and nothing else, and only individual addresses are ever queried; the connected exchange is called directly from the browser with the person's own read-only key (exchange-agnostically, never naming a single exchange as the only one) and CSV statements are parsed on this device; the wallet descriptor leaves the device only inside the encrypted backup exported, and a stored exchange key leaves it only in that backup and in direct requests to the exchange that issued it | static copy |
| Legal disclaimer | `Settings.privacy.legal` at `data-testid="settings-privacy-legal"`: `satbasis is a local-first portfolio and cost-basis tracker. Figures are estimates for information only — not financial, tax, or legal advice. Verify calculations against your records and consult a qualified tax professional.` in small muted text | static copy |

### Advanced / technical details disclosure

| Element | Value | Source |
| --- | --- | --- |
| Disclosure control | `Settings.advanced.title` (`Advanced / technical details`), focusable button with `aria-expanded`/`aria-controls`, at least 44px tall on mobile | static copy |
| Default state | collapsed on load; closed content is hidden and unreachable by keyboard and screen readers | internal |
| Contents | the unchanged Deployment card and Deleted entries card, revealed together when opened and placed below Delete all local data | internal |

## Contract additions this screen forced

| Addition | Why | Confidence |
| --- | --- | --- |
| `Preferences` (`currency`, `lastBackupAt`) in `lib/preferences-store.ts` | The first persistent local state the app owns. Currency is read app-wide (the home screen's price and portfolio queries), so it needs an observable store rather than component state. | Design decision. The real repository port (#30) may absorb this. |
| `LOCALES`, `DEFAULT_LOCALE`, `LOCALE_COOKIE`, `isLocale` in `i18n/config.ts` | Locale must be server-readable to select a message bundle, so it cannot live in the same `localStorage` store as currency. | Design decision. |
| `clearSources` in `lib/sources-store.ts`, `resetLedgerStore` in `mocks/ledger-store.ts` | Delete-all needs a real empty state; the existing `reset*` functions restore demo data, which is the opposite. `resetLedgerStore` resets the Dexie ledger for the test composition. | Design decision. |
| `clearLocalData` in `lib/local-data.ts` | One seam that #41 and the future repository port can both call, so the screen never reaches into two stores itself. It rejects with a `LocalDataClearError` carrying the ordered report of every clearer that completed before one refused, so the screen can name what was removed. | Design decision. |
| `registerLocalDataClearer` in `lib/local-data.ts` | The ledger is served from local persistence and, in tests, from MSW, so delete-all cannot know about either. The composition root registers the clearer under an id from `LocalDataClearPart`, keeping §8.3.2's "no inline component mocks" intact and letting the report name the part. | Design decision. |
| `replaceStores` in `lib/db/replace.ts` | No repository port covers a cross-store swap, and §5.1 confines Dexie to `lib/db`, so restore clears and rewrites the eleven stores inside one transaction there: the seven the payload carries (`events`, `deposits`, `sources`, `strike-keys`, `transfer-groups`, `deleted-events`, `statements`), plus the derived `addresses`, `utxos` and `coverage`, which a restore clears rather than rewrites, and the reconciliation records, which a restore clears because the backup does not carry them ([ADR-0085](../adr/0085-a-strike-account-is-reconciled-from-the-browser.md)). | Design decision. A port that owns a transaction would supersede it ([ADR-0021](../adr/0021-restore-replaces-local-state.md)); the three derived stores join the swap by [ADR-0026](../adr/0026-chain-state-is-derived.md) and [ADR-0084](../adr/0084-a-wallets-range-extends-by-a-batch-and-a-sync-costs-its-usage.md), the statement records by [ADR-0075](../adr/0075-a-statement-record-is-carried-not-derived.md), and the reconciliation records by ADR-0085. |

## Unknowns

- **Who owns the price provider and node endpoint?** #33 places the Electrum
  endpoint in "self-host mode" and leaves open whether a self-hosted relay
  proxies price lookups. Both are `apps/api` operator configuration, which the
  browser must not hold (§5.4). This screen shows them read-only rather than
  inventing an editable contract. #43 should hand the fields to #33.
- **No deployment-mode flag — the screen states one instance.** The privacy
  card describes the instance the person is on without a hosted/self-hosted
  flag, badge or column (#731).
- **Resolved — the backup format and membership are fixed.** Export writes a
  `.satbasis` v1 file (legacy `.zksats` files still restore) ([ADR-0020](../adr/0020-zksats-v1-backup-format.md)):
  events, deposits, sources with their wallet descriptors, the opt-in Strike
  keys and the preferences, never the price cache. The payload carries the
  stored `lastBackupAt`, while the header's export timestamp is authoritative
  for the reported age.
- **Resolved — the deletion is durable.** Sources (#95), the stored exchange
  key (#96) and the ledger are persisted, so `clearLocalData` empties them
  through the clearers the composition root registers and the deletion survives
  a reload. The ledger is the Dexie `events` store, cleared by
  `ledgerRepository.clear`; `mocks/ledger-store.ts` resets the same store for
  tests and is not a store of its own.
- **Resolved — preferences after a restore.** The payload's `currency` becomes
  the active currency and `lastBackupAt` is the header's `exportedAt`; the
  locale cookie and the theme are untouched because neither is in the payload
  ([ADR-0021](../adr/0021-restore-replaces-local-state.md), #99).
- **Is a one-option language selector worth showing?** It is honest about the
  preference existing and grows automatically, but it cannot do anything until a
  second message file ships.
- **Resolved — delete-all clears the `deposits` and `reconciliations` stores.**
  The registry holds the twelve clearers §Scope enumerates, and the `reconciliations`
  one runs `reconciliationRepository.clear` from
  `apps/web/src/lib/db/reconciliation-repository.ts` beside the `deposits` one's
  `clearDeposits`, so neither a Strike statement's reconciliation rows nor a
  Strike account's reconciliation record survives a delete-all — the same state a
  restore replaces ([ADR-0021](../adr/0021-restore-replaces-local-state.md),
  [ADR-0085](../adr/0085-a-strike-account-is-reconciled-from-the-browser.md)).
  The partial-clear report names the part as `Settings.danger.removed.deposits`
  and `Settings.danger.removed.reconciliations`.

## Removal candidates — fields no element renders

- `lastBackupAt` — `null` until the first successful export, then set by the
  export; the card renders `Settings.backup.never` until then. It stays because
  the age display is an acceptance criterion.
