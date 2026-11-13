# ADR-0053: The band decides a floor-shaped pair, and the outflow names its residue

- Status: Accepted
- Date: 2026-11-13
- Issues: #358. Supersedes ADR-0040's §"An own output is never a receipt
  candidate for the net shape", its floor-shape bullet, and nothing else in
  ADR-0040: the floor shape's candidacy is read from this record now, and the
  ticket pointer that bullet carried, which ADR-0052 moved from #266 to #358, is
  answered here. Answers the two pointers ADR-0052 left to
  #358: §"The floor shape is reported as one count", whose sentence sent the two
  sums away from any reader, and §"The floor shape's candidacy is ADR-0040's and
  is not narrowed here", whose sentence handed this record and the outflow
  detail's line to `#358`. Adds to: ADR-0007, ADR-0014,
  ADR-0021, ADR-0026, ADR-0027, ADR-0036, ADR-0041, ADR-0042, ADR-0046, ADR-0050.

## Context

ADR-0052 reported the spend whose net figure could not be derived and kept the
floor shape's receipt candidacy as ADR-0040 left it. Two stories produce that
shape — a co-spend another party's input funded, and a `spent` side the walk never
completed — over stored rows that are identical, because the part that differs is
not stored (ADR-0026). A floored outflow that pairs therefore reads on Activity
exactly like one whose figure was derived: `PortfolioWarning` carries a count
(ADR-0041) and says nothing about which reading it counted.

ADR-0052 left the two sums unreported and deferred, to #358, both the revision of
that rule's record and a line at the outflow detail carrying the sums and the fee.
This record answers both, and changes nothing about the figure, the fee, the
pairing status or the band.

## Decision

### The band decides the floor shape's pair

`isCandidate` in `packages/core/src/chain-state/produce.ts` accepts a candidate
when `|movedSatsOf(outflow) − output.valueSats| <= toleranceSats` (ADR-0027, whose
`toleranceSats` is 10 000 and `windowMs` 24 hours), and `movedSatsOf` is the
outflow's `sats` less the transaction's elected fee. `isOwnOutputOfTheNetShape`
filters the **net** shape alone, so a floor-shaped outflow's own output of the
same transaction is a candidate on the same terms as any other output.

Over one stored spent row of 100 000 with `spentFeeSats` 500, `movedSatsOf` is
99 500, so an own output of that transaction at 104 500 sits 5 000 inside the band
and pairs, and one at 111 000 sits 11 500 outside and does not. The two cases hold
the same rows and differ in that output's value alone: the band, not the shape,
decides. (The issue states the far case as 111 000 and "10 500 past it"; 111 000
is 11 500 from 99 500. The case keeps the issue's value and the property it asks
for — beyond the band, no candidate — and the arithmetic is `isCandidate`'s.)

The operand itself is pinned rather than restated: a third case holds the same
rows at 109 800, which sits 9 800 inside the band of the gross figure and 10 300
outside the band of the figure less the elected fee, so it refuses the candidate
only once the fee is subtracted.

### The rule is not narrowed and no parameter is re-tuned

The floor shape keeps today's candidacy. Narrowing it the way the net shape is
narrowed would leave a self-spend whose `spent` side is incomplete unable to pair
its own change: the outflow would stay `pending`, `isCandidate` requires
`pairingStatus === "pending"`, and an outflow that has gone `unpaired` never pairs
again automatically (ADR-0042), so the walk #337 adds could not repair it. The
co-spend's misreading is bounded by the band, and it is the one story no later row
can disambiguate.

### The two stories are one set of rows, and the copy names neither

The co-spend and the unfinished `spent` side produce the same rows and therefore
the same sums. Nothing derived from those rows can say which occurred, so a copy
that named one would assert a cause the rows do not carry — the class of copy
ADR-0050 §"The remainder is named for what it is" refused one record earlier. The
line therefore names the relation: the recorded figure is the sum of the rows the
wallet spent, the wallet's own outputs of the same transaction sum to more than
those rows, and the fee the figure already includes is named.

### The outflow detail carries the reading

Activity's event detail sheet renders that line for a `wallet-spend` outflow whose
transaction reads as the floor shape. Its two sums are the `UnderivedSpend`
entry's `spentSats` and `ownSats`, read from stored chain state; its fee is the
row's own recorded `feeSats`, because the entry carries no fee, and this is the
same figure the sheet's Fee row already renders, so no second, different fee
reaches the screen. The entry is the one derivation (ADR-0040 §"The derivation is
one function"); the sheet performs no arithmetic over the rows, and ADR-0046
keeps the reading derived at render rather than stored.

The line belongs to the row its own writer wrote. `residueOf` reads the event's
own `sourceId`, and `isWalletSpendOutflow` recognises the event by recomputing
its `id` and `externalId` for that source; with ADR-0014 making `sats`, `feeSats`
and `txid` source-owned, an imported `selfTransferOut`, a `wallet-spend` id
another wallet's writer computed, or any other event that happens to carry the
same `txid` renders nothing. The entry itself is keyed by `txid` alone — ADR-0052
keeps the wallet id out of `UnderivedSpend` — so a second source's own row over
the same transaction renders that entry's figures rather than nothing.

It renders whether or not the outflow has paired. A pair moves lots and does not
realise (ADR-0007), and `PortfolioWarning` carries only a count, so the sheet is
the only place a pair of a floored outflow can be read — and the paired reading is
exactly the one whose rows need naming.

Chain state is disposable and a restore clears it (ADR-0026, ADR-0021), so a
pending, failed or absent chain-state read is an absent line: never an error, and
never a zero for a missing sum. The read never gates the screen.

## Consequences

- `packages/core/src/chain-state/spend.test.ts` pins the band at both ends over
  one set of stored rows: "C1, C3 — pairs an own output 5 000 sats inside the
  band, whether a co-spend funded the spend or its spent side was never walked"
  and "C2, C3 — leaves an own output 11 500 sats past the band without a decision,
  over the same rows" — and pins the operand those ends are measured from:
  "C16 — puts an own output 10 300 past the band only once the elected fee is
  subtracted", which the gross figure's band would have accepted. No production
  arithmetic changed; `isCandidate`'s rule is the one the cases pin.
- `apps/web/src/hooks/use-chain-state.ts` is the one chain-state read, over
  `QUERY_KEYS.wallets.chainState`, called by `apps/web/src/hooks/use-portfolio.ts`
  (Home's read path) and by `apps/web/src/hooks/use-underived-spends.ts`, which
  keys `deriveUnderivedSpends`'s entries by `txid` for the screen; the wallet ids
  both take are `apps/web/src/hooks/use-wallet-ids.ts`. Each carries a
  colocated test: `use-chain-state.test.tsx` and `use-underived-spends.test.tsx`,
  whose "counts one transaction once across two copies of its rows" restates
  ADR-0052's C10 at the reading.
- `apps/web/src/app/(app)/activity/_lib/activity.ts`'s `residueOf` is the guard:
  it returns the three figures for a `wallet-spend` outflow its own writer wrote
  and `null` for every other row. `activity.test.ts` pins it: "reads the two sums
  and the row's own fee for a spend the pass floored", "reads the same two sums
  for a floored spend that has not paired", "reads nothing for an
  imported outflow carrying the same transaction", "reads nothing for a
  wallet-spend id another wallet's writer wrote", "reads nothing when the row
  records no fee", "reads nothing for a transaction the pass did not floor".
- `apps/web/src/app/(app)/activity/_components/ledger-event-detail.test.tsx` pins
  the copy: "names the two sums and the fee a floored spend's figure holds" and
  "renders no residue line for a row the sheet was given none for".
  `activity-screen.test.tsx` pins the wiring from stored rows to the rendered
  line — "renders the residue for the floored outflow the chain state carries",
  over rows the mocked store answers with — and pins that the read never gates
  the screen and never invents a figure: "renders the sheet without a residue
  line when a restore left the chain state empty", "... while it is pending" and
  "... while it fails".
- `apps/web/playwright/wallet-floor.spec.ts` records a floored spend end to end —
  a co-spend written as rows over `DEMO_CHAIN_FLOOR` — and reads the line on the
  opened outflow. `scripts/factory-verify.sh` runs it under the `integration`
  gate, so a checkout's `pnpm verify`-equivalent pass prints `PASS integration`
  only when the spec is green.
- `docs/design/field-lists/activity.md` states the line's copy key, its three
  figures, its derivation source, its guard and its absence.
- `docs/design/adr/0052-a-spend-whose-net-figure-could-not-be-derived-is-counted.md`'s
  two #358 sentences are disposed of by this record rather than edited in place:
  the two sums now reach a person at the outflow detail, and the revision of that
  rule is this record, with the rule itself standing.
- `pnpm --filter @zk-sats/core test:unit`, `pnpm --filter @zk-sats/web test:unit`
  and `pnpm --filter @zk-sats/web exec playwright test wallet-floor.spec.ts` carry
  all of the above from a fresh checkout.

## Non-goals

- Moving the figure or the fee off the floor shape (ADR-0040 rule order 3,
  restated by ADR-0052).
- Narrowing or re-tuning the floor shape's candidacy, or the band's parameters.
- Changing Home's underived-spend warning or its copy — ADR-0052 owns both, and
  this change adds a second reader rather than a second warning.
- Completing a spend's `spent` side by walking history the wallet never walked —
  #337 and ADR-0038's walk.
- Deciding what a `pending` outflow becomes, or a manual pairing panel — #200 and
  ADR-0042.
- Storing the residue as a Dexie version, an event field or a backup member
  (ADR-0046, ADR-0026, ADR-0019).
- Guessing which of the two stories a floored row is, or writing two events for
  one transaction.
