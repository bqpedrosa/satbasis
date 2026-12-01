# ADR-0084: A wallet's range extends by a batch, and a sync costs its usage

- Status: Accepted
- Date: 2026-12-01
- Issues: #216. Supersedes, by name and without editing any accepted record:
  ADR-0031's §"Nothing is offered at the deeper scan's own limit"
  (`docs/design/adr/0031-a-walk-that-has-not-proven-its-gap-offers-the-deeper-scan.md:44-48`)
  and its §Consequences bullet "The deeper scan is offered while it can change
  the answer and not after, so the control cannot be pressed for a result it
  cannot produce"; the glossary's **Gap limit** sentence "Progression beyond 100
  is out of scope for the deeper scan and would be a separate decision (#216)"
  (`docs/design/glossary.md:267-268`); and #476's limit rule, which the refresh
  set below replaces. Corrects, by clause-level supersession, ADR-0078's three
  identifier clauses that this change's rename leaves naming what it deletes —
  `:160-162` (`Sources.wallet.deeper.*` becomes `Sources.wallet.extension.*`),
  `:167-168` (`provenGap` becomes `storedGapState`) and `:173-174`
  (`offersDeeper` becomes `offersExtension`) — while ADR-0078's rule stands.
  Names as history the three records that cite this ticket
  as the owner of the question — ADR-0029 `:82`, ADR-0036 `:306` and ADR-0042
  `:215` — whose statements about the log stand. Adds to ADR-0026 and ADR-0029.
- Reads: `apps/web/src/lib/chain/wallet-scan.ts` (the walk, its plans and
  `observedBeyond`), `apps/web/src/lib/wallet-scan-run.ts` (the extension
  answer), `apps/web/src/lib/wallet-summary.ts` (`offersExtension`, the boundary
  state and the coverage instant), `packages/core/src/wallet/walk.ts`
  (`storedGapState`, `initialGapWalk`), `packages/core/src/contract/index.ts`
  (the warning kind and the coverage record),
  `apps/web/src/lib/db/chain-state-repository.ts` and
  `apps/web/src/lib/db/client.ts` (the coverage store),
  `apps/web/src/app/(app)/sources/_components/source-list.tsx` (the row and the
  press), `apps/web/src/app/(app)/_components/portfolio-warnings.tsx` (the
  link), `docs/design/glossary.md` (**Gap limit**) and
  `docs/design/field-lists/sources.md`.

## Context

ADR-0031 gave a wallet whose walk ended on a used boundary a **deeper scan**: it
re-derived the descriptor, re-queried from index 0 and stopped at 100 addresses
per chain. At that limit `offersDeeper` returned false, so a wallet used past
external index 99 was offered nothing rather than a press that repeated 100, and
the warning it saw was transient — after a reload it rendered its found totals,
its freshness and **Sync now**, with no statement that the walk stopped short.

Three facts have moved since. #263 (ADR-0079) put an address's page walk in the
relay, so progression is priced per address and paced there. #476 made **Sync
now** cover the depth the wallet was already walked to, so a wallet walked deeper
can learn about new activity past index 19. #220 (ADR-0078) made a refused
address leave the walk's rows committed, so a long extension no longer loses its
work to one unanswerable address. And the walk queries every derived address,
used or unused — that is how "unused" is learned and how the 20-address run
proves the end — so **depth is a recurring cost on every later sync**, not a
one-off price of the press that reached it.

## Decision

### The range is a fact about the wallet, and a press extends it

`depth` is `highest stored index + 1` per chain, derived from stored rows
(ADR-0026) and never persisted on the source. A press derives and queries
`[depth, depth + EXTENSION_BATCH_SIZE)` — the batch is **100** addresses per
chain — and an already-walked index produces no port call. There is **no
ceiling**: `DEEPER_ADDRESS_LIMIT` is removed and the person bounds the total by
choosing when to stop, so ten presses are ten extensions rather than one limit
reported ten times. A batch commits at the end, as a run does today, and a press
that dies writes what a run writes now (ADR-0078).

### The gap walk is seeded from the stored tail

`storedGapState(addresses)` reads the stored rows into `highestUsedIndex`, the
trailing `unusedRun` above it, `gapProven` and `depth`; `initialGapWalk(seed)`
starts the extension from those values instead of from `unusedRun: 0`. The
20-unused proof therefore spans the batch boundary — a chain with five stored
unused rows proves its gap after fifteen more — and the answer's
`usedBeyondPrevious` reports the truth about the previous high-water mark rather
than about the batch's first index. An unseeded walk would re-pay up to twenty
unused addresses and answer the wrong question.

### The offer rule reads the derived state, not a constant

`offersExtension` replaces `offersDeeper`: it is `!chain.gapProven` per chain,
true when either chain is unproven, and it reads no address count. The control is
offered for exactly as long as it can change the answer, at any depth, and the
constant that used to end the offer disappears with the limit.

### A sync re-queries the refresh set, not the depth

A sync re-queries every stored address that is **used**, every **hole** (an
unused row below the highest used, which the wallet may still hand out), and the
tail from `highestUsed + 1` until twenty consecutive unused are seen. That tail
runs past the stored depth where the stored unused tail is shorter than twenty,
so a shallow wallet's sync sees its twentieth unused address, proves its gap and
writes the rows it added; the alternative reading — a sync never touching an
unwalked index — leaves such a wallet unproven until a press. Stored unused rows
beyond that tail are not re-queried until a person extends. A
600-deep wallet with twelve used addresses and no holes therefore costs 32
history requests, not 600. Spends stay covered either way: `observedSpends`
re-reads the outspend of every stored utxo regardless of the walk.

### Two surfaces, and both clear themselves

- The **Sources row**, per chain: the depth walked, the boundary state, the
  coverage claim's own "as of", and the press while the chain is unproven. The
  row is derived from stored rows and survives a reload.
- **Home**'s `PortfolioWarnings`: a new `walletShortWalk` kind while any active
  wallet is unproven, linking to `/sources`, because the number it understates
  is on that card and Sources is the screen a person who never opens Sources
  does not see. A wallet whose walk is proven renders nothing.

### The five forms

Each is the smallest form the ticket's own words allow, and each is one line:

1. **The refresh set is not rendered.** The Sources row reports the depth and the
   boundary per chain; which indices a sync re-queries is the sync's business,
   and nothing beyond the set is queried either way.
2. **The beyond-walk sentence:** `Sources.wallet.extension.observedBeyond` —
   "{chain}: a transaction we saw pays an address beyond the range this walk
   covered." — stated per chain in the run's answer in place of that chain's
   probabilistic boundary line, and stored nowhere.
3. **The coverage "as of":** `Sources.wallet.coverage.asOf` — "range covered
   {age}" — with `{age}` in the row's existing minute/hour/day relative form, and
   freshness left to state its own separate claim.
4. **The warning's count is the unproven wallets,** one aggregated row with
   `sourceId` and `label` null and `count` equal to the active wallets whose walk
   has not proven its gap, in the shape `underivedSpend` already uses for its
   transactions.
5. **A proven chain under sync does nothing more:** it re-queries the refresh set,
   offers no press, and adds no failure of its own — the coverage row's write is
   best-effort, so a refused one takes nothing the walk committed with it.

### Coverage is the one new stored row

`WalletCoverage` (`id`, `walletId`, `chain`, `coveredAt`, keyed
`${walletId}:${chain}`) holds the instant the last walk that grew a chain past
its stored depth covered the range — a press, the intake walk that first covers
`[0, 20)`, or the first sync after a restore — in a
Dexie `coverage` store declared at version 10 and indexed by `walletId`. It is
chain state, so a restore clears it and carries none (ADR-0021, ADR-0026), and
`removeWalletChainState` drops it with the wallet. The row's write is
best-effort: a scan whose coverage write is refused still commits its address
rows and answers with its extension answer, and the row keeps the previous
instant it held, because criterion 10 asks this change to add no failure
behaviour of its own. Everything else stays derived:
the depth and boundary state are read from the stored address rows, and
`observedBeyond` lives on `ObservedChain` and the run's answer and never on a
row, so after a reload the boundary state is the only statement left.

## Consequences

- A wallet walked to any depth offers a press that can change the answer, and a
  press queries only addresses nobody has walked: an extension over a 20-deep
  wallet asks for indices 20–119 and an already-walked index is never re-queried
  (`apps/web/src/lib/chain/wallet-scan.test.ts`, §"an extension's range", which
  counts the port's calls).
- The 20-unused proof spans the batch boundary because the seed carries the
  stored tail (`packages/core/src/wallet/walk.test.ts`, and the seeded case in
  `wallet-scan.test.ts` where five stored unused rows prove after fifteen).
- A deep wallet stays cheap to sync: 600 stored rows with twelve used cost 32
  history requests (`apps/web/src/lib/wallet-scan-run.test.ts`, §"the refresh set
  a sync re-queries"), and ten presses are ten extensions
  (`wallet-scan-run.test.ts`, the ten-press case). A shallow wallet's sync proves
  its gap without a press: a 20-deep chain used at index 5 re-queries 0–25 and
  reads `complete`, because the tail runs to the twentieth unused past the stored
  depth (`wallet-scan-run.test.ts`, "runs the tail past the stored depth so a
  shallow wallet can prove its gap").
- A wallet that observed a payment past its walk says so as a fact, and one that
  observed none keeps its boundary statement (`wallet-scan.test.ts`, the two
  `observedBeyond` cases); the sentence is
  `apps/web/messages/en.json`'s `Sources.wallet.extension.observedBeyond`.
- The Sources row renders the depth, the boundary and the coverage instant from
  the stored rows and the `coverage` store
  (`apps/web/src/app/(app)/sources/_components/source-list.test.tsx`), and Home
  carries `walletShortWalk` while a wallet is unproven
  (`apps/web/src/lib/portfolio-snapshot.ts`, `deriveWalletShortWalks` in
  `apps/web/src/lib/wallet-summary.ts`). The row is dated by any walk that grows
  a chain past its stored depth — the intake walk that first covers `[0, 20)`
  included — and a refused coverage write leaves the walk's rows and answer
  intact (`wallet-scan-run.test.ts`, "dates the coverage from the intake walk that
  first covers the range" and "keeps the scan and its answer when the coverage
  row cannot be written").
- The schema register gains version 10 and its migration test
  (`docs/design/schema-versions.md`, `apps/web/src/lib/db/client.test.ts`), and a
  restore clears the claim (`apps/web/src/lib/db/replace.test.ts`).
- The glossary's **Gap limit** states the behaviour instead of deferring #216 —
  each chain's own depth, no floor — and `docs/design/field-lists/sources.md`
  states the offer rule as `gapProven` and drops the sentence that a second
  deeper scan uses the same 100.
- The cost the change refuses: a sync no longer re-queries a deep unused tail, so
  an address handed out from that tail is learned when the wallet next spends or
  when a person extends, not on the next sync. That is the trade the refresh set
  makes, and it is what keeps depth from becoming a tax.
