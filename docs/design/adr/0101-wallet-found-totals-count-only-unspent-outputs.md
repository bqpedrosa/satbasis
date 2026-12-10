# ADR-0101: Wallet found totals count only unspent outputs

- Status: Accepted
- Date: 2026-12-10
- Issues: #570
- Supersedes: ADR-0036 §Consequences' found-totals bullet
  (`docs/design/adr/0036-a-wallets-spend-is-one-ledger-outflow.md:294-296`,
  "The wallet row's found totals keep `field-lists/sources.md`'s literal rule:
  a stored spent output still counts in its "outputs" and sats, because the
  rule's subject is the stored rows and the row remains what the scan
  observed"), only as a statement that a spent output counts in the found
  totals. Also ADR-0062 §Consequences' clause at
  `docs/design/adr/0062-a-deleted-entry-leaves-a-tombstone-the-producers-read.md:229-232`
  naming "the figure a wallet row counts once an output's receipt is
  tombstoned, which is the stored `utxos.valueSats` sum
  `apps/web/src/lib/wallet-summary.ts` already renders", only as scoped to a
  spent output: an unspent output whose receipt is tombstoned still counts.
  ADR-0036's spend, election, fee and linkage rules and ADR-0062's tombstone
  behaviour stand, and no accepted record is edited.
- Reads: ADR-0036 (`:294-296`), ADR-0062 (`:229-232`), ADR-0026 (chain state
  is derived, never a balance source), ADR-0077 (the undecided-outputs
  figure), ADR-0078 (the `inconclusive` lower bound), ADR-0084 (coverage and
  `offersExtension`),
  `packages/core/src/chain-state/row.ts` (`spentByTxid`),
  `packages/core/src/chain-state/wallet-spend.ts` (the string-`spentByTxid`
  spent test), `apps/web/src/lib/wallet-summary.ts` and
  `docs/design/field-lists/sources.md`

## Context

An emptied wallet read as if it still held its lifetime receives: a wallet
with every stored output spent showed its found totals — "57 addresses ·
17 outputs · 8,460,622 sats" — over an empty wallet (#570). ADR-0036's
found-totals bullet required that reading, because its rule's subject was
every stored row. The field list repeated it at §Screen's "found at its
addresses" row and in §Wallet row's "Found totals" paragraph, both defining
the figure over all stored `utxos` rows and their `valueSats` sum.

## Decision

1. **The found totals count a stored output only while `spentByTxid` is
   `null`.** `summariseWalletChainState` in
   `apps/web/src/lib/wallet-summary.ts` contributes a row to the total and
   per-chain `outputs` count and `sats` sum only then. A string
   `spentByTxid` excludes the row whether the spend is confirmed
   (`spentBlockHeight` set) or a mempool spend (`spentBlockHeight` and
   `spentBlockTime` still `null`). The predicate reads `spentByTxid` alone —
   not `spentBlockHeight`, `spentFeeSats`, `blockHeight` or
   `linkedEventId` — reusing the codebase's own spent test.
2. **An unspent output counts confirmed and unconfirmed alike**, including
   one whose `linkedEventId` names a deleted entry: the summary reads no
   tombstone set and no `linkedEventId`, so deletion alone moves neither
   total, and a spent output is excluded because it is spent, never because
   its receipt was deleted.
3. **A `null` spend is unobserved, not verified unspent.** The totals count
   the stored rows the chain has not marked spent; they claim nothing more.
4. **Nothing else in the summary moves.** `addresses`, `walkedTo`,
   `boundaryState`, `gapProven`, `coveredAt` per chain, the totals
   `addresses`, and `offersExtension` are computed exactly as before, so
   `deriveWalletShortWalks` reads the same values. A wallet whose every
   stored output is spent therefore reports `outputs: 0` and `sats: 0` while
   its address-side fields still report the stored walk.
5. **Spent rows remain stored.** The filter is at summary read, not
   deletion, and no stored shape, Dexie schema version or `.zksats` member
   changes. Scan spend-marking, fee derivation and event linkage keep their
   behaviour, as does `deriveUnlinkedOutputs` (ADR-0077): the undecided
   figure is not re-derived from the narrowed totals.

## Consequences

- **Evidence a fresh checkout carries.** `apps/web/src/lib/wallet-summary.ts`
  (`summariseWalletChainState`'s `spentByTxid === null` filter) and
  `apps/web/src/lib/wallet-summary.test.ts`'s "counts only unspent stored
  outputs in the found totals", "reports zero outputs and sats when every
  stored output is spent" and "excludes a spent row written through
  `recordUtxos` and keeps it stored" cases — the first mixing unspent,
  confirmed-spent, mempool-spent and unconfirmed-unspent rows across both
  chains over an unspent output whose `linkedEventId` names a deleted entry,
  and asserting the address/gap/boundary/coverage fields beside the narrowed
  totals. The commands are the unit subset
  `pnpm --filter @zk-sats/web exec vitest run src/lib/wallet-summary.test.ts --coverage.enabled=false`,
  `pnpm lint` and `pnpm typecheck`.
- **The specification states the new rule in the same change.**
  `docs/design/field-lists/sources.md`'s §Screen "found at its addresses"
  row and §Wallet row's "Found totals are what the scan observed" paragraph
  define the figure over unspent stored outputs, retaining "confirmed and
  unconfirmed alike", the deleted-receipt statement as qualified by
  spent-ness, "never a holdings or portfolio figure" (ADR-0026), and the
  `inconclusive` lower bound (ADR-0078); its §Chain-state note states that
  the totals count rows not marked spent and claim no verified-unspent
  wallet. No line still defines the totals over all stored rows.
- **ADR-0026 stands unamended.** The narrowed figure is still not a holdings
  figure: it is a lower bound when `inconclusive`, it includes unconfirmed
  outputs, and it keeps counting an unspent output whose receipt was deleted.
- **ADR-0077 stands untouched.** `deriveWalletUnlinkedOutputs` and its
  suites keep their population, change exclusion and tombstone handling.
