# ADR-0088: Realised P&L is read from the lots a disposal drew

- Status: Accepted
- Date: 2026-12-03
- Issues: #495
- Reads: ADR-0033 (the draws, the consuming table, the partial-consumption floor
  and `unbackedSats`), ADR-0034 (the derived estimate, the coverage table, the
  comparability verdict and no FX), ADR-0050 (one fee per transaction, elected
  per caller, and the remainder that is not a fee), ADR-0037 (the tail of the
  draw and the determinism contract), ADR-0010 (a fee is a disposal of its sats),
  ADR-0007 (an unpaired outflow is read as a disposal), ADR-0012 (`amountMinor`
  is required on a disposal and absent from every transfer), ADR-0014
  (`amountMinor` is source-owned), ADR-0043 (`0` and `null` are never conflated),
  ADR-0019 and ADR-0046 (nothing derived is stored) and ADR-0087 (a
  single-currency log is valued in its own currency)
- Answers: ADR-0033 §"One pure function, one result object" — "A realised-P&L
  ticket re-derives them from the log, which stays possible because nothing here
  is persisted" — and ADR-0036's non-goal "a spend's fiat value and realised P&L
  (#224)". It states the readings #495's AC 8 leaves to the delivery, and the
  card's states. No accepted record is edited.

## Context

Home reports the stack's value, its range change and the unrealised gain. The
walk already draws the lots a disposal consumes: `consume` in
`packages/core/src/accounting/walk.ts` calls `drawLots` and keeps only
`unbackedSats`, and `moveOutflow`'s gross draw keeps only the moved placements,
so the slices exist for the length of one call and are discarded. ADR-0033
deliberately returns no per-disposal allocations and hands them to a later
ticket; ADR-0034's coverage and estimate rules already exist; #224 is closed.
This record is the reading that ticket asked for, and the card element that
shows it.

## Decision

**`realisedPnl(events, prices, groups)` in
`packages/core/src/accounting/realised-pnl.ts` returns one `Realisation` per
consuming event**, in ADR-0033's total order — ascending `occurredAt`, then `id`
in UTF-16 code-unit order. It walks the log through the same machinery
`unrealisedGain` uses (`orderLog` → `createLotState` → `initialMovements` →
`advanceTo`), reads no clock, no storage, no network and no randomness, and
mutates neither its arguments nor module state. Nothing is stored; the rows are
derived on every read (ADR-0046).

Each row carries the event (`eventId`, `occurredAt`), the sats it realised
(`sats`), the sats no lot explained (`unbackedSats`), the proceeds the event
records (`proceedsMinor`) in its `settlementCurrency` (`currency`), the basis the
drawn slices carried (`basisMinor`), the qualification (`coverage`), the
currencies the figure spans (`currenciesPresent`) and the gain (`gainMinor`).

### Which events realise

The walk's own consumption is the list, and the recorder sits at it:

- a `disposal` realises its gross `sats`, with `feeSats` already inside that
  figure and never added (ADR-0033 §"`feeSats`" — no variant consumes
  `sats + feeSats`);
- an `unpaired` `selfTransferOut` realises its gross `sats`, because ADR-0007
  reads an unpaired send as a disposal; its fee is inside `sats` too;
- a validly paired `selfTransferOut` realises only its elected fee: the tail of
  its gross draw, `sats − movedSatsTotal`, where `movedSatsTotal` is
  `movedSatsOf` for a 1:1 pair and `planMovement`'s `entry.movedSats` for a group
  member. That is `effectiveFeeSats` bounded by `sats`, elected per caller by
  `feeReadingOutflowIds` as ADR-0050 states, so there is no second election and
  no fee the lots did not consume. A group's `unplacedSats` comes out of the
  moved portion, so it is never recorded as a fee;
- a `pending` outflow, the moved sats of a valid pair, a `selfTransferIn`
  (pending or unpaired), an `acquisition`, an `unknownBasisAcquisition` and a
  broken pair (both rows transfers, both `paired`, each naming the other) realise
  nothing, because the walk consumes nothing for them.

A zero or absent fee writes no row.

### The proceeds, and the event that records none

A `disposal`'s proceeds are its `amountMinor`, read unadjusted: `amountMinor` is
source-owned (ADR-0014) and a re-import overwrites it; the fee is sats, not fiat,
and the taxonomy has no fiat-fee field (ADR-0010; ADR-0035 puts Coinbase's fee
inside `Total`).

No transfer carries `amountMinor` (ADR-0012), so a fee and an unpaired outflow
record no proceeds. **`proceedsMinor` is `null` for them and `gainMinor` is
`null`** — a loss of the whole drawn basis is not struck, because that would read
an absent field as a consideration of zero, which ADR-0043 refuses. The row
still names the event's `settlementCurrency`, which every event carries.

### The basis, the coverage and the sats no lot explains

The basis a row reports is the sum of the slices the shipped draw took: a whole
slice takes all of its basis, a partial slice takes `floor(b × q / s)` in
`BigInt` through `allocateBasis`, and no second division exists in the reading. A
fee's slices are the tail of its outflow's gross draw — ADR-0033's `A − M` and
ADR-0037's tail rule — never a pro-rata of the whole draw.

A slice's `basisProvenance` is the lot's, never the realising event's: a
`disposal`'s own `basisProvenance` is schema-legal but establishes no basis
(ADR-0007).

`coverage` re-scopes ADR-0034's table to the sats the draw took:
`knownSats + estimatedSats + unknownSats` is `sats − unbackedSats`, never the
event's `sats` when part of it was unbacked, and `knownBasisMinor +
estimatedBasisMinor` is exactly the basis the gain subtracts. A recorded `0`
basis keeps its provenance and counts known. A `null` basis is estimated at
ADR-0034's rule — the nearest usable price point at or before the lot's
`acquiredAt`, floored in `BigInt`, applied to the sats the slice gave up, in the
series' currency — and is `unknown` when no such point exists; it is never zeroed
and never given a later point. A lot whose provenance is `estimated` counts
estimated even with a non-null basis, as `resolveEstimatedBasis` already decides.

`unbackedSats` is the sats the event consumed that no open lot explained
(ADR-0033 §"A draw that cannot be satisfied"); no lot or basis is invented for
them. A fee reports `0` there: it is the tail of a draw, and a draw that could
not cover the outflow simply leaves a shorter tail; the outflow's shortfall stays
the lot state's own `unbackedSats`.

### The currency verdict is per realisation

The gain is struck only when the proceeds' currency and every drawn slice's basis
currency agree. A recorded basis is denominated in the `settlementCurrency` of
the event its `acquisitionEventId` names (a `Lot` carries no currency of its
own); an estimated slice is struck in the price series' currency.
`currenciesPresent` names the distinct currencies, sorted, so a withheld row says
why rather than refusing bare.
`gainMinor = proceedsMinor − (knownBasisMinor + estimatedBasisMinor)` when the
set holds one currency; otherwise `null` — never `−basis`, never `0`, and no
conversion or cross rate exists in the module (ADR-0034 §"No FX"). A
single-currency log is therefore struck in its own currency (ADR-0087), and a
mixed log still strikes a disposal whose lots share its currency, which is the
grain this record takes.

### The card

Home's portfolio card renders one realised element beside the gain and change
boxes. Its aggregate is the sum of `snapshot.realised`'s `gainMinor` over the rows
whose `proceedsMinor` is non-null and whose `currency` is the card's currency —
the recorded-proceeds disposals in the portfolio's currency. The element shows
`Portfolio.notComputed` when that set is empty, `Portfolio.realisedWithheld`
naming the rows' `currenciesPresent` when one of them cannot strike a gain, and
otherwise the signed fiat figure through `@/lib`'s `Intl` formatters. A fee or
unpaired row is not aggregated because its proceeds are not recorded. The element
is derived web-side and stored nowhere.

## Consequences

- **The reading's cases.**
  `packages/core/src/accounting/realised-pnl.test.ts` holds the disposal, the
  unpaired outflow, the no-disposal log, the ordering and determinism cases, the
  elected fee and its tail basis, the zero and absent fee, the one-fee-per-
  transaction and unplaced-sats cases, the four negative shapes and the broken
  pair, the partial and tail basis arithmetic, the estimate and the unknown
  population, the three-population partition, the recorded zero, the unbacked
  sats, the provenance case and the two currency cases.
  `pnpm --filter @zk-sats/core exec vitest run src/accounting/realised-pnl.test.ts`
  runs them from a fresh checkout.
- **The recorder.** `packages/core/src/accounting/walk.ts`'s `LotState` gains
  `consumptions`; `consume` records the draws its own `drawLots` call returned,
  and `moveOutflow` records the tail of its gross draw. The existing accounting
  suite runs over the same tree: `pnpm --filter @zk-sats/core test:unit`.
- **The web seam.** `apps/web/src/lib/portfolio-snapshot.ts`'s
  `DerivedPortfolioSnapshot.realised` is held by
  `apps/web/src/lib/portfolio-snapshot.test.ts`'s "carries the realised rows the
  log derives"; the card's states by
  `apps/web/src/app/(app)/_components/portfolio-card.test.tsx`'s "renders the
  realised figure of a disposal", "renders the no-disposal state on a comparable
  log" and "withholds the realised figure when the disposal draws another
  currency".
- **The browser case.** `apps/web/playwright/portfolio.spec.ts`'s "renders the
  realised figure of a log that holds a disposal" drives the demo ledger's
  `evt_sale_1` (`packages/core/src/fixtures/ledger.ts`: 100 000 sats for 6 200
  EUR, drawing recorded EUR lots) through Home and reads `-€11.33`.
- **The specification.** `docs/design/field-lists/home.md`'s realised rows and
  `docs/design/glossary.md`'s **Realised P&L** entry state the same reading.
- **Nothing stored.** No Dexie version, `.zksats` member, repository port,
  `apps/api` route or stored shape changes; a later pairing or estimate changes
  the figure without a migration (ADR-0019, ADR-0020, ADR-0026, ADR-0046).
- **No accepted record is edited.** This record supersedes nothing; it answers
  ADR-0033's hand-off and ADR-0036's non-goal, and ADR-0034, ADR-0043, ADR-0050
  and ADR-0087 stand.

## Non-goals

- FX conversion, a cross rate or a display currency for the realised figure
  (ADR-0034 §"No FX").
- A second lot-selection strategy or a jurisdiction's lot method (ADR-0033;
  `FIFO_LOT_STRATEGY` remains the only one).
- A store, Dexie version, `.zksats` member, repository port or `apps/api` route
  for the rows.
- A screen or route of its own: the figure belongs to Home's portfolio card.
- Striking a fee's or an unpaired outflow's gain from an invented consideration —
  `null` is the reading, and a later ticket that records a consideration may
  revisit it.
