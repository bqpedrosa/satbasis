# ADR-0033: Lots are read from the event log

- Status: Accepted
- Date: 2026-10-23
- Issues: #226, #224, #227, #230
- Reads: ADR-0004 (core is pure), ADR-0007 (`pending` is provisional,
  `unpaired` is a disposal), ADR-0010 (a sats fee is a disposal), ADR-0012
  (`LedgerEvent` fields, `feeSats` on the base), ADR-0022 (an inbound Strike row
  is a `pending` `selfTransferIn`), ADR-0027 (a pair is both sides `paired`,
  each other's ids; an outflow's `sats` is gross). It supersedes none of them.

## Context

`packages/core/src/accounting/` is the first half of the accounting engine: a
pure, synchronous function that turns a `LedgerEvent` log into the parcels of
sats the stack is made of. #227 values those lots, #228 derives the portfolio
snapshot and #230 renders the breakdown from them, so every figure those tickets
report inherits this record's contract and arithmetic.

The corpus fixes the properties and not the numbers. The glossary defines a
**Lot** as "a parcel of sats with a single basis, created by an acquisition and
consumed by a disposal", FIFO by default with the strategy as a parameter, cost
basis in integer minor units, and basis moving with the sats across a
self-transfer; ADR-0010 says "a network fee in sats *is a disposal* of that
amount"; ADR-0022 makes an inbound Strike row a `pending` `selfTransferIn` whose
accounting reading is a receipt whose basis the ledger does not know. #226 names
the obligation — "partial consumption's rounding rule and remainder-allocation
policy are written down and invariant-tested" — and no document carried a value
for it, the lot contract, the fee rules, the inbound direction or a consumption
larger than the log establishes.

Those five questions were put to the maintainer and answered on 2026-10-23; this
record is the answer, and #226 implements it.

## Decision

### One pure function, one result object

`computeLots(events, strategy)` in `packages/core/src/accounting/`, exported
through the module's `index.ts` and the `@zk-sats/core` barrel, walks a copy of
the log in a total order — ascending `occurredAt`, then `id` compared in
UTF-16 code-unit order (`<`/`>`; never `localeCompare`) — and returns:

```ts
type Lot = {
  acquisitionEventId: string;
  acquiredAt: number;
  sourceId: string | null;
  sourceLabel: string | null;
  sats: number;
  satsRemaining: number;
  basisMinor: number | null;
  basisProvenance: BasisProvenance;
};

type Lots = {
  lots: Lot[];
  totalBasisMinor: number;
  unknownBasisSats: number;
  pendingOutflowSats: number;
  brokenPairEventIds: string[];
  unbackedSats: number;
};
```

It reads no clock and takes no `now`: no member of the result is
time-dependent, and valuation — where `now` belongs — is #227's. It reads no
storage, DOM, network or randomness, and mutates neither argument.

`lots` carries the open lots only, in the total order. A lot whose remaining
sats reach zero is closed and absent, so every returned lot has
`satsRemaining > 0`. `totalBasisMinor` is a reported field — the sum of every
non-null `basisMinor` in `lots` — so #226's `sum(lot.basis) == totalBasis` is
stated against the returned object rather than a caller's re-sum.
`unknownBasisSats` is the summed `satsRemaining` of the null-basis lots: they are
inside `lots`, which is where their coverage lives, and outside
`totalBasisMinor`, which is never made to look complete by counting them as
zero. A genuine zero basis is `basisMinor: 0` with the event's own provenance,
inside the total; `null` and `0` are never conflated.

`acquisitionEventId` and `acquiredAt` are the opening event's `id` and
`occurredAt`, unchanged by a movement. `acquiredAt` is the epoch-millisecond
integer the schema holds — the answer's snippet wrote `string`, and the contract
(`ledgerEventBaseSchema`) types `occurredAt` as `z.number().int()`; converting
would invent a format and a timezone the corpus does not state. `sourceId` and
`sourceLabel` are copied verbatim from the opening event and move together; a
`null` on the event stays `null`, and no source is invented — the schema makes
both nullable, ADR-0023 makes the pair local-owned, and the portfolio breakdown
already has an `unknown` bucket for it.

`basisProvenance` is the opening event's own value. This engine never writes
`paired`: the glossary's `paired` means "basis carried across a self-transfer",
which describes a movement, not a lot's origin, and a lot is "created by an
acquisition". A movement re-homes a lot and keeps its provenance. The schema's
enum has five members; the four the product's producers write (`recorded`,
`estimated`, `user`, `unknown`) are total over the log they produce, and a
schema-legal `paired` on an acquisition is copied rather than rewritten.

No per-disposal allocations are returned. A realised-P&L ticket re-derives them
from the log, which stays possible because nothing here is persisted: a lot is a
value computed on every read, not a stored record (ADR-0004, ADR-0019, ADR-0006).
No store, Dexie version, repository port, route, screen or backup member is
added.

`unpaired` is reachable in the product, not only by fixture: no *completed
counterparty search* writes it before #200, but `unpairLedgerEvent` does, when a
user unlinks a pair from the Activity detail sheet (ADR-0022, ADR-0032). The
reading below is the same whoever wrote the status.

### Opening a lot

| Event | `basisMinor` | `basisProvenance` |
| --- | --- | --- |
| `acquisition` | its `amountMinor` | its own |
| `unknownBasisAcquisition`, `amountMinor` null | `null` | `unknown` |
| `unknownBasisAcquisition`, `amountMinor` non-null | that `amountMinor` | its own |
| `selfTransferIn`, unresolved (`pending`, `unpaired`, or a broken pair) | `null` | `unknown` |
| `selfTransferIn`, validly paired | opens no lot | — |
| `selfTransferOut` | opens no lot | — |

An acquisition's `feeSats` is ignored: no sats leave the user's custody at an
acquisition, and `amountMinor` is the basis. A source that later populates a sats
fee on a purchase needs a new decision, not a guess here.

An opening of zero sats opens a lot that is closed immediately: it holds no
quantity, so it is absent from `lots` and its basis is outside the total. No
producer writes one; the alternative — a returned lot with `satsRemaining: 0` —
would contradict the contract.

### Consuming by a strategy

A `disposal` and an `unpaired` `selfTransferOut` consume open lots in the
strategy's order; FIFO is the only strategy shipped (`FIFO_LOT_STRATEGY`), and
the argument answers *in what order* lots are drawn, never *how much basis* a
draw takes, so a jurisdiction mandating another method replaces the selection
and nothing else. Within a lot the draw comes from the front of its quantity.

The lot-selection order is the acquisition order of the total order. Every
consumer of sats — a disposal, an unpaired outflow, a paired movement and its
fee — draws through the same helper, so the arithmetic exists once.

### Partial consumption

For a draw of `q` sats from a lot with `s` remaining sats and `b` remaining
basis (integer minor units, `0 < q <= s`):

- **A whole lot** (`q = s`) takes all of `b` without dividing, and closes.
- **A partial draw** allocates `floor(b × q / s)`, and the lot keeps
  `b − floor(b × q / s)`.

The division is evaluated as integer arithmetic (`BigInt`), so no double ever
rounds a basis, whatever the magnitude. The residual `b × q mod s` is neither
discarded nor spread across lots: it stays in the remaining basis of the lot
that consumed — under FIFO the earliest open lot in the total order — and is
taken with that lot when it is later closed. The invariant is exact at every
step: `allocated + remaining == the lot's basis before the step`.
`Math.round`, `toFixed` and float division of a basis appear nowhere.

### `feeSats`

`sats` is gross on every outflow. ADR-0027 proves it for the one case with data —
an outflow matches a received output net of its fee, `sats − feeSats ==
output.valueSats` — and ADR-0012's base shape gives no variant a second meaning
for the same field. The sats placed with a counterparty are therefore
`sats − feeSats`, and the fee is sats that left the user's custody.

| Variant | What consumes | What moves |
| --- | --- | --- |
| `disposal` | `sats` (the fee is inside it, never added) | — |
| `unpaired` `selfTransferOut` | `sats` | — |
| `pending` `selfTransferOut` | nothing, fee included | — |
| `paired` `selfTransferOut` | `feeSats`, as a fee disposal whose proceeds are out of scope | `sats − feeSats` |
| `selfTransferIn` (unresolved) | nothing | — |
| `acquisition` | nothing; `feeSats` is ignored | — |

`null` counts as zero and an explicit `0` is a real fee subtracting nothing. No
variant consumes `sats + feeSats`; adding a disposal's fee to its `sats` would
consume the fee twice. A `feeSats` greater than its `sats` is schema-legal and
unproduced: the effective fee is bounded by `sats`, so the movement takes
nothing, the whole gross is the fee, and the excess is not consumed — no
negative sats or basis can arise.

A draw that cannot be satisfied by the open lots consumes every lot in order and
reports the excess once as `unbackedSats`: sats the log does not explain. The
engine never invents a basis or a lot, never yields a negative `satsRemaining`
or `basisMinor`, and `unbackedSats` is `0` when every consumption is backed.
Refusing the input is rejected — statements are imported monthly and a later
period may be the first one, so a partial log is a state the product permits —
and opening an implicit no-basis lot for the shortfall is rejected, because a
lot is "created by an acquisition" and no event would be behind it.

### A paired transfer is one movement

A pair is valid only when both rows are transfers, both carry `pairingStatus:
"paired"`, and each names the other in `pairedEventId`, one `selfTransferOut` and
one `selfTransferIn` — the invariant ADR-0027 writes. Then:

- the `selfTransferIn` side opens no lot, adds no sats and no basis, consumes
  nothing and realises nothing;
- the outflow draws its gross `sats` from the open lots at its own source in the
  strategy order. The first `sats − feeSats` of what is drawn is re-homed to the
  receiving event's `sourceId`/`sourceLabel` — the sats and their basis move
  together — and the rest is consumed as the fee.

Sats and basis are conserved: the movement creates and destroys nothing. The
inbound row's own `sats` is not added; the pair is one movement, and the outflow
is the side that removed sats from custody.

**Representation.** A lot the movement takes whole is re-homed in place: its
source pair is rewritten and its `acquisitionEventId`, `acquiredAt`, `sats`,
`basisMinor` and `basisProvenance` are unchanged, so a whole-lot transfer adds no
lot. A lot the movement takes only partly is divided into two lots sharing the
acquisition's identity: the retained part keeps the original lot's position, its
`sats` and its source pair, with the drawn sats and their basis removed; the
moved part is a new lot placed immediately after it, carrying the moved sats as
its `sats`, the moved basis, the receiving source pair and the acquisition's
`acquiredAt` and provenance. Because `sats` is "the sats the lot opened with", a
moved part's `sats` is the sats it moved with. No total changes with the
representation — the alternative, re-homing the lot and creating the retained
remainder, reports the same `totalBasisMinor`, `unknownBasisSats` and holdings.

Within a drawn piece split between movement and fee, the moved basis is
`floor(A × m / q)` for drawn basis `A`, moved sats `m` and drawn sats `q`; the fee
takes `A − that`, so the fee absorbs the split's rounding residual and every
minor unit stays accounted for.

### Inbound transfers

A `selfTransferIn` that is `pending` or `unpaired` — and one whose `paired` row
has no usable counterpart — opens a no-basis lot: `basisMinor: null`, provenance
`unknown`, its sats in holdings and in `unknownBasisSats`, outside
`totalBasisMinor`, consuming nothing and realising nothing. This is ADR-0022's
accounting reading taken as written: the ledger was short by 144 404 sats because
inbound rows produced no record, and sats that stay invisible until someone pairs
them reproduce that defect. The event's `type` stays `selfTransferIn`; the
no-basis lot is an accounting reading, never a retyping.

The collision between two unresolved sides is counted, not guessed. A `pending`
outflow keeps its lot open (ADR-0007) and a `pending` inflow opens a no-basis lot,
so the same sats can be counted twice; the engine holds no pairing evidence and
must not invent it. `pendingOutflowSats` reports the exposure — the recorded
`sats` of every outflow read as pending, whether or not the open lots cover it —
so a consumer can qualify the figure. It changes no lot, no basis and no other
member, and it is never netted against holdings. Counting the inbound only when
no unresolved outflow exists is rejected: it is order-independent but false as
soon as an unrelated outflow is imported. Counting only the outflow is rejected:
it under-reports a genuine third-party receipt, which is precisely ADR-0022's
defect.

### A broken pair is read as pending

A row with `pairingStatus: "paired"` is read as pending when its `pairedEventId`
is null, names an id absent from the log, names a non-transfer, names a
counterpart that does not point back, names a counterpart that is not itself
`paired`, or names a same-direction transfer. It consumes nothing, realises
nothing; an outflow's lots stay open, an inflow opens a no-basis lot, and the
event's id is listed in `brokenPairEventIds`, unique and in the total order. A
valid pair is not listed.

Reading it as `unpaired` is rejected — it would realise a disposal on a corrupt
row — and throwing is rejected, because a pure function over the log is total and
a corrupt row must not blank the portfolio. ADR-0022 is unchanged, and `unpaired`
keeps its own reading: an `unpaired` outflow consumes.

### The pending reading

A `pending` `selfTransferOut` is provisional in ADR-0007's sense: no counterparty
search has completed, so its sats stay with the user, its lot stays open against
the source it left, nothing is consumed — fee included — and nothing realises.
An `unpaired` outflow is a disposal (ADR-0007), and the engine reads it that way
regardless of which writer set the status.

## Consequences

- Every later figure is derived from the log on every read; no lot is stored, and
  a corrected import changes the lots without a migration.
- The floor-and-residual rule is now a money decision the whole product inherits:
  changing it is a new ADR, not an edit, and the golden fixtures pin it.
- Unknown-basis sats are visible in the holdings and excluded from the cost basis
  until #227 values them; the double count between two unresolved sides is
  visible as `pendingOutflowSats` rather than silently resolved.
- A partial movement divides a lot, so a lot's `acquisitionEventId` is not
  unique in `lots`; #230 groups by source pair and sums basis, which the division
  does not disturb.
- `unbackedSats` names the part of a statement the log cannot explain. It is a
  reported figure, not a correction, and #230's warnings can read it.
- Duplicate event ids are outside this contract: ADR-0014 makes identity the
  event's external id, so a log that repeats one is a defect upstream and the
  order of two equal keys falls back to input position.
