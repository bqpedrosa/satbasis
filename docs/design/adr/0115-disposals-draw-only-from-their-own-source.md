# ADR-0115: Disposals and unpaired outflows draw only from their own source

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-14
- Issues: #627
- Reads: ADR-0033 (lots read from the event log: consuming by a strategy,
  partial consumption, the paired transfer as one movement),
  ADR-0050 (a movement's remainder is unplaced, the fee read once),
  ADR-0037 (one movement may be many events),
  ADR-0088 (realised P&L read from the lots a disposal drew),
  ADR-0091 (a declared disposal consumes the outflow's lots),
  ADR-0107 (Home valued in the display currency, rows summing to the
  headline), ADR-0109, ADR-0111 and ADR-0112 (statement-lag virtual
  outflows),
  `packages/core/src/accounting/walk.ts`,
  `packages/core/src/accounting/consume.ts`
- Supersedes: ADR-0033 §"Consuming by a strategy"'s global-pool sentences —
  "A `disposal` and an `unpaired` `selfTransferOut` consume open lots in the
  strategy's order" and "Every consumer of sats — a disposal, an unpaired
  outflow, a paired movement and its fee — draws through the same helper" —
  as scoped to a `disposal`, an `unpaired` outflow and a `disposed` outflow;
  ADR-0088 §Decision's basis clause, "The basis a row reports is the sum of
  the slices the shipped draw took", to the extent those slices came from
  other sources; and ADR-0033 §"A paired transfer is one movement"'s "The
  inbound row's own `sats` is not added", as scoped to a counterpart pair
  whose moved amount exceeds the inflow. Every other clause of those records
  stands, and no accepted record is edited.

## Context

ADR-0033 read consumption as one global pool in the strategy's order: a
`disposal` or an `unpaired` `selfTransferOut` drew open lots wherever they
sat, and every consumer drew through the same helper over the whole pool.
A paired movement already drew only from the lots at its own source, and
the statement-lag virtual outflows (ADR-0109, ADR-0111, ADR-0112) already
filtered the same way. The `consume()` path shared by a `disposal`, an
`unpaired` outflow and a person-declared `disposed` outflow (ADR-0091) was
the remainder: it consumed another source's lots, with their basis, when
its own source ran short — so a source's breakdown row drifted from its
own lots, a realisation reported basis drawn from a source the event never
touched, and the shortfall surfaced at the wrong source.

A valid 1:1 counterpart pair had the mirror defect on the receiving side:
the whole moved amount (`sats` less the elected fee, ADR-0050) was placed
at the counterpart whatever the inbound row recorded, so destination lots
could exceed the sats the counterpart received. ADR-0033's paired-transfer
clause ("the inbound row's own `sats` is not added") fixed the placement at
the outflow's figure and said nothing about an inflow smaller than what
moved.

## Decision

1. **A `disposal`, an `unpaired` outflow and a `disposed` outflow draw only
   from lots whose `sourceId` strictly equals the event's own `sourceId`** —
   `null` included, so a source-less event draws only source-less lots and
   no source is substituted for a missing one, exactly as a paired
   movement's draw at its own source already filtered
   (`moveOutflow` in `packages/core/src/accounting/walk.ts`). The strategy's
   order within the source, ADR-0033's floor-and-residual partial-consumption
   arithmetic and the `unbackedSats` shortfall rule are unchanged: sats
   beyond the source's open lots are unbacked, no lot or basis is invented
   for the excess, and every other source's lots are untouched in sats and
   basis.
2. **Realised P&L reads own-source slices only.** A realisation's basis is
   the sum of the slices its own-source draw took, `unbackedSats` is the
   own-source shortfall, and `coverage` partitions `sats − unbackedSats`
   over those slices — ADR-0088's basis and coverage clauses as superseded
   above, its arithmetic otherwise standing.
3. **A counterpart pair places destination lots at the received amount:**
   `min(moved, inflow.sats)`, where moved is `sats` less the elected fee
   (ADR-0050's election stands and is not recomputed here). The placed lots
   carry the counterpart's `sourceId`/`sourceLabel` and their moved basis,
   split by the same floor rule as any placed draw. When moved exceeds the
   inflow, the excess is unplaced in the grouped reading (ADR-0050,
   ADR-0037): it leaves the source's lots, is placed nowhere and is recorded
   as no fee — it does not join the fee tail a paired outflow realises.
   When the inflow exceeds moved, placement stays at the moved amount and
   the inbound excess creates no lot and no sats.
4. **Grouped movements, pending and broken-pair readings are unchanged.**
   A group's null-receiving segment already carried its remainder as
   `unplacedSats`; Decision 3 reads a 1:1 pair's excess the same way, in
   the counterpart branch only. ADR-0037's groups, the pending reading and
   the broken-pair reading stand byte-for-byte, as do the already
   source-filtered virtual outflows (ADR-0109, ADR-0111, ADR-0112).

## What stands, by name

- ADR-0033's floor-and-residual partial-consumption arithmetic and its
  `unbackedSats` rule, its paired-transfer representation and its pending
  and broken-pair readings.
- ADR-0050's fee election (read once, at a transaction's first outflow) and
  its grouped `unplacedSats`; ADR-0037's transfer groups; ADR-0091's
  `disposed` reading, which travels the same `consume()` path and so takes
  Decision 1 without a new rule; ADR-0107's rows summing to the headline,
  which now sum each source's own remaining lots; ADR-0088 apart from the
  basis clause superseded above.

## Rejected alternatives

- **Fall back to other sources when the event's own source runs short** —
  that is the global pool this record retires. It attributed one source's
  outflow to another's lots and basis, and hid the shortfall as unbacked at
  the wrong source.
- **Substitute a source for a `sourceId: null` event** — refused for the
  same reason: strict equality, `null` included, is the filter a paired
  movement already applied, and a missing source names no account whose
  lots a disposal could have spent.
- **Record the counterpart excess as a fee** — capping the moved total
  instead of the placement would have pushed the excess into the fee tail
  `moveOutflow` records as a consumption, realising it at no proceeds.
  Refused: grouped movements read the same excess as unplaced and never as
  a fee (ADR-0050, ADR-0088), and a 1:1 pair is the n = m = 1 case.

## Consequences

- Held by `packages/core/src/accounting/walk.ts` — the source filter at the
  `consume()` call site (lot selection only; `drawLots` in
  `packages/core/src/accounting/consume.ts` is unchanged, its other callers
  already supplying source-scoped lots) and the placement cap in
  `applyOutflow`'s counterpart branch, which sends the moved excess to a
  null receiving segment as a group sends its remainder.
- `packages/core/src/accounting/compute-lots.test.ts` holds "an unpaired
  outflow draws only from its own source", "a disposal draws only from its
  own source", "a disposed outflow draws only from its own source", the
  `sourceId: null` case, "a counterpart pair creates destination lots at
  the received amount" and its opposite-direction case;
  `packages/core/src/accounting/realised-pnl.test.ts` holds the own-source
  basis reading and the absence of a fee realisation for the unplaced
  excess; `packages/core/src/accounting/group-movement.test.ts` holds the
  grouped, paired, pending and broken-pair readings unchanged;
  `packages/core/src/accounting/composition.test.ts` holds each source's
  row to its own lots with the rows still summing to the headline; and
  `apps/web/playwright/portfolio.spec.ts` holds the breakdown scenario
  showing each source's sats from its own lots after an unpaired outflow at
  another source.
- **Nothing is stored:** no Dexie version, `.zksats` member,
  `LedgerEvent`/`Lot`/`Realisation` field, repository port or backup shape
  changes (ADR-0019, ADR-0046). The walk is a derived reading; Home, the
  breakdown and realised P&L change because the walk they share changes.
- No accepted record is edited; `docs/design/glossary.md` was checked and
  no sentence there restates a global draw pool — its FIFO entry speaks of
  the shared helper, which stands, while selection is now per source.

## Non-goals

- **Re-electing the fee or moved amounts in paired movements** — ADR-0050's
  election stands; Decision 3 caps placement at the inflow and recomputes
  nothing.
- **Missing events** — an emptied exchange whose final withdrawal is in no
  imported statement is data completeness, not walk arithmetic, and stays
  unbacked under Decision 1 exactly as it was unbacked before.
- **Pairing bands and sealing (#624)** — which outflows become `unpaired`
  is untouched; only what an `unpaired` outflow consumes changes.
