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
  local stores into a `.zksats` v1 file and downloads it, and a successful
  export sets `lastBackupAt`, so the card reports an honest age. Restore takes
  the file and its passphrase, validates the whole payload in memory, exports
  the current data automatically, replaces every store in one transaction and
  reports the file's own export time as the backup age. The format is
  [ADR-0020](../adr/0020-zksats-v1-backup-format.md); the swap and the ordering
  are [ADR-0021](../adr/0021-restore-replaces-local-state.md).
- **Delete-all reaches every durable store and the mock.** It clears the
  sources store and the stored exchange keys (#95, #96), resets the
  preferences, clears the locale cookie, clears the persistence-request flag so
  the next write asks the browser again (#100), and clears the TanStack Query
  cache. The MSW ledger store is cleared too, but the screen has no mock
  knowledge: the mock composition root registers a clearer through
  `registerLocalDataClearer` (`mocks/register-local-data.ts`), so §8.3.2 is kept
  and the ledger seam is in one place. The sources and key deletions survive a
  full page reload; the MSW ledger store stays mock-only until the ledger port
  lands (#31).

## Screen

| Element | Value | Source |
| --- | --- | --- |
| Page title | `Shell.nav.settings` | static copy |
| Page description | `Settings.description` | static copy |
| Section: preferences | `Settings.preferences.title`, `.description` | static copy |
| Display currency | `SUPPORTED_CURRENCIES` (`USD`, `EUR`), labelled via `Settings.preferences.currencies.*` | static list, user input |
| Language | `LOCALES`, labelled via `Settings.preferences.locales.*` | static list, user input |
| Theme | `system`, `light`, `dark`, labelled via `Settings.preferences.themes.*` | static list, user input |
| Per-field help | `Settings.preferences.*Help` | static copy |

### Deployment (read-only)

None of these is editable here; the relay owns them, and the browser cannot
reach a node directly (`README.md`, `CONTRIBUTING.md` §5.4, #33).

| Element | Value | Source |
| --- | --- | --- |
| Section title, description | `Settings.deployment.title`, `.description` | static copy |
| Relay endpoint | `env.NEXT_PUBLIC_API_URL` | build-time config |
| Price provider | `Settings.deployment.managedByRelay` | static copy |
| Node endpoint | `Settings.deployment.managedByRelay` | static copy |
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
| Failure message | `Settings.backup.error` | derived |
| Encryption notice | `Settings.backup.notEncrypted` states that live browser storage is not encrypted and only the exported file is | static copy |
| Not-recoverable note | `Settings.backup.notRecoverable` | static copy |
| Cancel, export | `Settings.backup.cancel`, `.exportConfirm` | static copy |
| Restore dialog: title, description | `Settings.backup.restoreTitle`, `.restoreDescription` | static copy |
| Backup file field | `<input type="file" accept=".zksats">`, labelled `Settings.backup.restoreFileLabel`, operable from the keyboard | user input |
| Restore passphrase field | entered by the user, `type="password"`, never rendered, logged or cached beyond the dialog | user input |
| Replacement notice | `Settings.backup.restoreDescription` says the file replaces the local stores | static copy |
| Safety-export notice | `Settings.backup.restoreDescription` says the current data is exported to a new file first; `Settings.backup.restoreSafety` says that file is encrypted with the passphrase just entered, so one passphrase opens both and a forgotten one loses both | static copy |
| Restore failure message | `Settings.backup.restoreErrorCorrupt`, `.restoreErrorVersion`, `.restoreErrorUnreadable` or `.restoreErrorFailed`, chosen by the failure reason | derived |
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

### Delete all local data

| Element | Value | Source |
| --- | --- | --- |
| Section title, description | `Settings.danger.title`, `.description` | static copy |
| Action button | `Settings.danger.action` | static copy |
| Confirm title, description | `Settings.danger.confirmTitle`, `.confirmDescription` | static copy |
| Confirm, cancel | `Settings.danger.confirmAction`, `.confirmCancel` | static copy |
| Pending confirm | `Settings.danger.confirmPending` replaces `Settings.danger.confirmAction` on the confirm while the deletion runs | static copy |
| Deletion | clears sources and the stored exchange keys, resets preferences (currency, backup age and theme), clears the locale cookie, clears the persistence-request flag so the next write asks the browser again, clears the query cache and the MSW ledger store | derived |

### Trust statement

Copy mirrors `README.md` and `CONTRIBUTING.md` §5.4 and must stay in step with
both.

| Element | Value | Source |
| --- | --- | --- |
| Section title, description | `Settings.trust.title`, `.description` | static copy |
| Self-hosted column | `Settings.trust.selfHosted.title`, `.body` | static copy |
| Hosted column | `Settings.trust.hosted.title`, `.body` | static copy |
| Shared statement | `Settings.trust.shared` states that only individual addresses are ever queried, and that the wallet descriptor leaves the device only inside the passphrase-encrypted `.zksats` file a person exports, as does a read-only Strike key kept on this device | static copy |
| Encryption statement | `Settings.trust.storage` states that live browser storage is not encrypted and only the exported `.zksats` file is | static copy |
| Eviction risk | `Settings.trust.eviction` states that the browser may clear this storage, so the exported file is what survives | static copy |

## Contract additions this screen forced

| Addition | Why | Confidence |
| --- | --- | --- |
| `Preferences` (`currency`, `lastBackupAt`) in `lib/preferences-store.ts` | The first persistent local state the app owns. Currency is read app-wide (the home screen's price and portfolio queries), so it needs an observable store rather than component state. | Design decision. The real repository port (#30) may absorb this. |
| `LOCALES`, `DEFAULT_LOCALE`, `LOCALE_COOKIE`, `isLocale` in `i18n/config.ts` | Locale must be server-readable to select a message bundle, so it cannot live in the same `localStorage` store as currency. | Design decision. |
| `clearSources` in `lib/sources-store.ts`, `clearLedgerStore` in `mocks/ledger-store.ts` | Delete-all needs a real empty state; the existing `reset*` functions restore demo data, which is the opposite. | Design decision. |
| `clearLocalData` in `lib/local-data.ts` | One seam that #41 and the future repository port can both call, so the screen never reaches into two stores itself. | Design decision. |
| `registerLocalDataClearer` in `lib/local-data.ts` | The ledger is served from MSW today and from local persistence later, so delete-all cannot know about either. The composition root registers the clearer, keeping §8.3.2's "no inline component mocks" intact and making the future port a cleaner swap. | Design decision. |
| `replaceStores` in `lib/db/replace.ts` | No repository port covers a cross-store swap, and §5.1 confines Dexie to `lib/db`, so restore clears and rewrites the six stores inside one transaction there: the four the payload carries, plus the derived `addresses` and `utxos`, which a restore clears rather than rewrites. | Design decision. A port that owns a transaction would supersede it ([ADR-0021](../adr/0021-restore-replaces-local-state.md)); the two derived stores join the swap by [ADR-0026](../adr/0026-chain-state-is-derived.md). |

## Unknowns

- **Who owns the price provider and node endpoint?** #33 places the Electrum
  endpoint in "self-host mode" and leaves open whether a self-hosted relay
  proxies price lookups. Both are `apps/api` operator configuration, which the
  browser must not hold (§5.4). This screen shows them read-only rather than
  inventing an editable contract. #43 should hand the fields to #33.
- **How is the deployment mode detected?** The screen describes both modes and
  does not claim which one is active. A hosted/self-hosted flag does not exist
  yet.
- **Resolved — the backup format and membership are fixed.** Export writes a
  `.zksats` v1 file ([ADR-0020](../adr/0020-zksats-v1-backup-format.md)):
  events, deposits, sources with their wallet descriptors, the opt-in Strike
  keys and the preferences, never the price cache. The payload carries the
  stored `lastBackupAt`, while the header's export timestamp is authoritative
  for the reported age.
- **Resolved — the deletion is durable.** Sources (#95) and the stored exchange
  key (#96) are persisted, so `clearLocalData` empties both through their
  registered clearers and the deletion survives a reload. The MSW ledger store
  is still mock-only until the ledger repository port lands (#31).
- **Resolved — preferences after a restore.** The payload's `currency` becomes
  the active currency and `lastBackupAt` is the header's `exportedAt`; the
  locale cookie and the theme are untouched because neither is in the payload
  ([ADR-0021](../adr/0021-restore-replaces-local-state.md), #99).
- **Is a one-option language selector worth showing?** It is honest about the
  preference existing and grows automatically, but it cannot do anything until a
  second message file ships.

## Removal candidates — fields no element renders

- `lastBackupAt` — `null` until the first successful export, then set by the
  export; the card renders `Settings.backup.never` until then. It stays because
  the age display is an acceptance criterion.
