# ADR-0120: ADR-0038's wallet-row section is superseded by the wallet panel

- Status: Accepted
- Date: 2026-12-15
- Issues: #673
- Reads: ADR-0038 (§"The wallet row reports what the history found",
  `docs/design/adr/0038-a-wallets-history-is-read-to-its-last-page.md:190-198`),
  ADR-0101 (the unspent reading this record restates for the drawer),
  ADR-0096 (the supersession shape this record follows), ADR-0077 (the
  undecided figure's derivation), ADR-0078 (the `inconclusive` lower bound),
  ADR-0084 (coverage and freshness as separate claims),
  `apps/web/src/lib/wallet-summary.ts`,
  `apps/web/src/app/(app)/sources/_components/source-wallet-panel.tsx`,
  `apps/web/src/app/(app)/sources/_components/source-list.tsx` and
  `docs/design/field-lists/sources.md`
- Supersedes: one section of ADR-0038, and only that section. Nothing in
  ADR-0038 is edited, and no other rule it states moves.

  1. ADR-0038 §"The wallet row reports what the history found"
     (`docs/design/adr/0038-a-wallets-history-is-read-to-its-last-page.md:190-198`):

     > One consequence is worth stating in this record because this change is
     > what makes it visible at scale: the wallet row's "found" totals count
     > every stored `utxos` row, so a wallet imported today reports the outputs
     > it ever received, held or spent, not only what it holds — an address
     > whose history is fully spent is counted with the rest. That is what
     > `docs/design/field-lists/sources.md` already says the row reports, and
     > what the wallet is *worth* is Home's figure derived from the ledger
     > event log (ADR-0034), never this row.

     Both halves of that statement are displaced: the totals no longer count
     every stored row (ADR-0101's reading, restated in §Decision), and they are
     no longer reported by a wallet row at all — the wallet panel in the
     source-details drawer reports them. The rest of ADR-0038 stands:
     §Decision's page reads, its no-ceiling rule and its cost bounds, and its
     §Consequences. ADR-0101 stands whole; it superseded ADR-0036's
     found-totals bullet and scoped ADR-0062's clause, and did not name this
     section, which is the gap this record closes.

## Context

ADR-0038's row section stated the reading its change made visible at scale:
the Sources wallet row's found totals counted every stored `utxos` row, held
or spent. ADR-0101 later narrowed the figure — a stored output counts only
while `spentByTxid` is null — superseding ADR-0036's bullet that had stated
the every-row rule for the row, but naming neither ADR-0038 nor this section.
The section therefore still reads as though the row reported lifetime
receives.

The row no longer reports any found figure. The "Found at its addresses"
column is removed from the Sources table for every source kind — header,
found cell, per-chain coverage tooltip, under-totals undecided line and the
non-wallet placeholder — because the wallet panel landed by #671 and #672
already carries all three figures in the source-details drawer: the per-chain
found line, the coverage line, the undecided figure above zero, the lower-bound
reading, and the UTXO list under the pinned header block. What a wallet is
worth remains Home's ledger-derived figure (ADR-0034), never the panel's
totals and never the row's.

The log is append-only (`docs/design/adr/README.md`), so the retirement is a
record that quotes the section, in ADR-0096's shape. The current
specification moves with it in the same change: `docs/design/field-lists/sources.md`
no longer describes the removed column at any of the places that named it.

## Decision

### The drawer's totals carry ADR-0101's reading

`summariseWalletChainState` in `apps/web/src/lib/wallet-summary.ts` contributes
a stored output to the found totals only while `spentByTxid` is null
(`apps/web/src/lib/wallet-summary.ts:84`): a string `spentByTxid` excludes the
row whether the spend is confirmed or still a mempool spend. An unspent output
counts confirmed and unconfirmed alike, including one whose receipt was
deleted; a spent output is excluded because it is spent, never because its
receipt was deleted. Spent rows remain stored, and the summary is unchanged
by this ticket. The wallet panel renders that summary per chain — the found
line at `source-wallet-panel.tsx:123` (`wallet-chain-<chain>-found`), the
coverage line at `:133`, and the undecided figure at `:151`
(`wallet-panel-undecided`, only above zero) — and re-derives nothing.

### No found figure is reported by a Sources row

The Sources table has five columns — Source, Type, Status, Last synced,
Actions — and no row states found totals, per-chain coverage, or an
undecided figure. The column's copy key (`Sources.columns.found`) and the
non-wallet placeholder key (`Sources.wallet.row.none`) are retired; the keys
the panel reads are retained. Wallet row actions (Sync now, Search the next
100 exactly when `offersExtension` holds), scan progress and result
reporting, and every non-wallet row are otherwise unchanged: while a wallet
scans, the syncing/progress text renders in the row's status cell
(`wallet-syncing`, `source-list.tsx:179`), and the extension-answer and
refusal rows span the table's five columns (`colSpan={5}`,
`source-list.tsx:262` and `:292`). Coverage does not move onto the row
anywhere else (#670); the coverage/freshness split itself stands (ADR-0084).

## Consequences

- **The reading is printed from a fresh checkout.** `sed -n '80,86p'
  apps/web/src/lib/wallet-summary.ts` prints the `utxo.spentByTxid === null`
  filter, and `sed -n '273,288p' docs/design/field-lists/sources.md` prints
  §Wallet row's "Found totals are the wallet panel's figures" paragraph
  stating ADR-0101's reading under the panel, with the `inconclusive` lower
  bound.
- **The panel carries what the column carried.** `rg -n
  'wallet-chain-\$\{chain\}-found|wallet-panel-undecided'
  'apps/web/src/app/(app)/sources/_components/source-wallet-panel.tsx'`
  prints the per-chain found line and the undecided line, and `rg -n
  'renders no Found column for any kind'
  'apps/web/src/app/(app)/sources/_components/source-list.test.tsx'` prints
  the case holding the table's five columns and the absence of the found
  cell, coverage tooltip and under-totals line on wallet and non-wallet rows.
- **No removed surface remains in production or in the browser suites.**
  `rg -n 'wallet-found|wallet-coverage|wallet-unlinked|columns\.found'
  'apps/web/src/app/(app)/sources/_components/source-list.tsx'
  'apps/web/src/app/(app)/sources/_components/sources-screen.tsx'
  apps/web/messages/en.json apps/web/playwright/*.spec.ts` prints nothing;
  the negated assertions in `source-list.test.tsx` assert that same absence.
- **The specification states the panel placement and nothing else.**
  `sed -n '370,380p' docs/design/field-lists/sources.md` prints the coverage
  paragraph restated in the wallet panel with no beside/tooltip location, and
  `rg -n 'beside the found totals|Found column' docs/design/field-lists/sources.md`
  prints nothing.
- **No accepted record is edited.** `git show --stat HEAD` names this
  change's one added record, its index row in `docs/design/adr/README.md`
  and the field-list amendment, and no edited accepted record; `git log
  --oneline -1 --
  docs/design/adr/0038-a-wallets-history-is-read-to-its-last-page.md` prints
  that record's own author commit, and likewise `git log --oneline -1 --
  docs/design/adr/0101-wallet-found-totals-count-only-unspent-outputs.md`
  for ADR-0101.
- **The gates run over the tree this record lands in.** `pnpm --filter
  @zk-sats/web exec vitest run
  'src/app/(app)/sources/_components/source-list.test.tsx'
  'src/app/(app)/sources/_components/source-details-drawer.test.tsx'
  --coverage.enabled=false`, `PLAYWRIGHT_PORT=<port> pnpm --filter
  @zk-sats/web exec playwright test playwright/sources.spec.ts
  playwright/wallet-history.spec.ts`, `pnpm lint` and `pnpm typecheck` —
  or `bash scripts/factory-verify.sh 673`, which runs the project's gates
  and prints one `PASS` line per gate it ran.

## Non-goals

- **Editing ADR-0038 or ADR-0101 in place.** The log is append-only; this
  record supersedes the one section and leaves both records as written, and
  the rest of ADR-0038 — the history read to its last page, with no page
  ceiling — stands unedited.
- **Moving found, coverage or undecided onto any other row surface.** The
  status cell takes only the pre-existing syncing/progress text; no figure
  the column carried reappears on a row (#670).
- **Changing the wallet panel, the drawer, or `summariseWalletChainState`.**
  ADR-0101's reading and its derivation stand; the panel already carries the
  figures.
- **Any Dexie version, backup format, relay contract or source-identity
  change.** None is made.
