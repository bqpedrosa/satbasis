# Glossary

The ubiquitous language for satbasis. The code and this file must agree; when
they do not, one of them is a bug. Terms marked **open** have no agreed
definition yet and are awaiting an ADR.

## Ledger

**Ledger event** — one thing that happened to the user's bitcoin or the money
that bought it, in the form the domain understands. The event log is the single
source of truth; lots, balances and metrics are recomputed from it. Defined in
`packages/core` as a discriminated union (ADR-0005) whose five types are
`acquisition`, `disposal`, `selfTransferOut`, `selfTransferIn` and
`unknownBasisAcquisition` (ADR-0010).

**Transaction** — one on-chain transaction, identified by `txid`. It may write
several ledger events at several sources, it owns exactly one fee and one set of
outputs, and it is neither a ledger event nor a movement. Its fee is read once,
at its first outflow in the movement's order, so a transaction that spends at two
watched sources is conserved as one movement (ADR-0036, ADR-0050). An event whose
`txid` is `null` belongs to no transaction and reads its own fee.

**Acquisition** — bitcoin received for a known cost. Carries the fiat amount
paid and a basis provenance. A `Purchase` row becomes an acquisition.

**Disposal** — bitcoin leaving the user's control for value. Realises a gain or
loss and consumes lots. A source-reported sale is a disposal; an unpaired
`selfTransferOut` is interpreted as one (ADR-0007), and so is one a person
declares `disposed` (ADR-0091).

**Self-transfer** — bitcoin moving between locations the same user controls. The
sats it places realise nothing and carry their basis; what a movement consumes is
its elected fee — the tail of the outflow's gross draw, realised at no recorded
proceeds — and a group's `unplacedSats`, which realises nothing (ADR-0050,
ADR-0088). An outflow the log leaves `unpaired` is a disposal (ADR-0007), and so
is one a person declares `disposed` (ADR-0091). Split
into `selfTransferOut` (leaving a location) and `selfTransferIn` (arriving). A
Strike `Receive` or `Credit` row and a Coinbase `Receive` row become a
`selfTransferIn` left `pending`, because the statement proves sats arrived but
not where from (ADR-0022, ADR-0035). A spend that returns change to an address of
the same wallet is neither a receipt nor a second movement: the spend is the
movement, its outflow reports the sats that left the wallet — the destination
plus the fee — and the change's sats stay held at the spending wallet, with their
basis, and write no receipt (`pendingOutflowSats` reads that recorded figure
until the outflow pairs). A pure self-spend, whose every output is an address of
the same wallet, keeps the gross figure, because the gross figure *is* its
destination receipt's pair by the identity `sum(own outputs) = sum(spent rows) −
feeSats` (ADR-0027, ADR-0036, ADR-0037, ADR-0040).

A self-transfer may be a **movement of many events**: n `selfTransferOut` rows and
m `selfTransferIn` rows asserted by a person to be one movement, valid when
`sum(inflow.sats) <= sum(outflow.sats) − sum(elected fee)` — one fee per
**transaction**, read at its first outflow in the movement's order, with every
other event of that transaction reading none — equality is the ordinary case and
a shortfall is accepted. A pair is the n = m = 1 case. When the inflows fall
short, the group consumes the difference with its basis and reports it as
**`unplacedSats`**, sats that left a wallet and reached no destination the log
records; the shortfall is never written onto an event's `feeSats`. The movement's
allocation order is `occurredAt`, then id, so two machines derive the same lots
(ADR-0037, ADR-0050).

**Deletion** — a person's removal of one stored ledger event from this device's
ledger, confirmed in Activity. The `events` row goes, and beside it — in the same
transaction — a **tombstone** is written into the `deleted-events` store: the
removed event's `id` and the deletion's `deletedAt` beside provenance copied from
that row at delete time — `occurredAt`, `type`, `sats`, `sourceLabel` and
`description` (nulls copied as null, and a later source rename or removal leaving
the captured fields unchanged). It writes no counterpart, no `transfer-groups`
row, no source and no stored key. It is a hard delete: the ledger's own reads do
not count or draw the tombstone, while a read-only Deleted entries list in
Settings renders every stored tombstone with its deletion and event dates,
type, sats, source and description, using explicit unrecorded/not-provided
fallbacks for legacy rows whose provenance fields are absent and offering no
restore or un-delete control. What reads the tombstone for suppression is the
producer that wrote the entry, which then writes nothing back — a re-import of
its statement and a wallet pass over its output both leave the entry deleted.
Tombstones are never compacted or expired, and entries deleted before provenance
was captured are not backfilled. The tombstone travels inside the encrypted
backup, so a restore writes it back (ADR-0057, ADR-0062, ADR-0100, ADR-0128).

**Reassignment** — a person's move of one stored ledger event to another stored
account, written as `sourceId` and `sourceLabel` from that one `Source` row in one
update, with the event's `id`, `externalId` and pairing fields left as they were.
It is not a re-import merge: no source row arrived and no identity changes
(ADR-0014, ADR-0057). A target that is not stored is refused, and a producer pass
that finds the row it wrote carries the pair rather than reclaiming it, so a
reassignment survives a re-import and a rescan that a deletion does not.

**Withdrawal** — not a ledger event type. #30 listed it, but it had no meaning
distinct from a `disposal` or a `selfTransferOut`; it was removed (ADR-0010).

**Fee** — a cost charged in sats (network fee) or fiat (exchange fee). It is an
amount on the event that incurred it (`feeSats`), not a ledger event type. A
sats fee is accounted as a disposal of that amount (#30, ADR-0010). A fee a source
did not report stays `null` on the event and is never invented. A transaction's
fee is read once, at its first outflow in the movement's order; a movement whose
inflows fall short of its outflows' net reports the difference as
**`unplacedSats`**, not as a fee, on the group's own summary, with the basis of
the tail of the draw as its basis, and writes nothing to `feeSats` (ADR-0037,
ADR-0050).

**Unknown-basis acquisition** — bitcoin received without a known reason or cost:
a gift, a reward, a P2P purchase with no record. Held explicitly rather than
valued at zero. Its reason may later be classified by the user. An unpaired
`selfTransferIn` is an unknown-basis acquisition in accounting terms — its basis
is unknown and it never realises — while its event `type` stays
`selfTransferIn` (ADR-0022); #32 values it from the user's price or from
fair-market value on receipt.

## Money and amounts

**Sat (satoshi)** — 1/100,000,000 of a bitcoin. All bitcoin amounts are integer
sats; no floating point ever holds a bitcoin amount.

**Minor unit** — the smallest integer unit of a fiat currency: cents for EUR and
USD. All fiat amounts are integer minor units; no floating point ever holds a
fiat amount.

**Settlement currency** — the fiat currency a specific event was actually paid
in (`EUR`, `USD`, ...). It is a property of the event, not a display setting,
because cost basis is fixed in the currency paid (#30). For a receipt whose basis
is estimated, it names the currency the estimate is denominated in, because no
fiat was paid at receipt; the value is chosen once, at creation, and a later
preference change rewrites no past receipt (ADR-0027). Display conversion reads
it and never rewrites it: the stored amount stays in this currency, and any
figure shown in the display currency is derived from it at read time (ADR-0107).

**Display currency** — the currency read from the saved preference, the one
currency Home's headline figures are struck in: the price card and its chart, the
portfolio's value, cost basis and gain, every breakdown row and the realised
figure (ADR-0107). It is a preference, not a record: choosing it never rewrites a
stored basis, which stays in its event's `settlementCurrency` (ADR-0043,
ADR-0027); a recorded figure in another currency reaches the screen only as a
converted basis or converted proceeds, derived at read. An event's own amount
line (Activity) still reads in its `settlementCurrency`.

**Ledger valuation currency** — retired as a display reading (ADR-0107): no
figure on Home is struck in the log's own currency any more, and a log whose
valuation currency differed from the preference is no longer captioned for that
difference. The term survives only as scoped to wallet-writer stamping: the
writer still reads the log and the preference to stamp a new wallet event's
`settlementCurrency` in the ledger-or-preference currency (ADR-0087's write
path, which stands). It chooses no displayed figure.

**Per-source valuation currency** — retired as a display reading (ADR-0107):
every breakdown row, stored-source and unknown alike, is struck in the display
currency, so no row carries a currency of its own and the rows' values sum to
the headline. The term survives only in the writer-stamping sense above; it
names no row currency (ADR-0106's per-source reading is superseded).

**Converted basis** — a lot's recorded basis expressed in the display
currency at the FX rate for the lot's acquisition date, derived at read time
for that reading and frozen there — never reconverted at today's rate. The
stored amount is unchanged and stays in its `settlementCurrency`; no converted
amount is stored (ADR-0107, ADR-0046). A lot already denominated in the display
currency needs no conversion, and an estimated lot with no carried recorded
basis to convert is struck directly in the display currency; an estimated
statement-lag candidate's carried exchange-lot portion converts once at its
drawn lot's acquisition date (ADR-0136).

**FX impact** — the component of the unrealised gain attributable to currency
movement since acquisition: the residual of the total gain once the BTC
component is taken, so BTC component + FX impact = total gain by construction.
It is €0 when no conversion happened — a lot already in the display currency,
or an estimated lot struck directly in it (ADR-0107) — and an estimated
statement-lag candidate whose carried exchange-lot basis converts once at its
drawn acquisition date also carries no FX impact (ADR-0136).

**BTC component** — the price component of the unrealised gain split: the
local-currency price gain (value at the head BTC price in the lot's recorded
currency, minus its recorded basis) converted at the current FX rate, the head
of the FX series. With FX impact it sums to the total gain in the display
currency (ADR-0107).

**Reference time** — the head usable price point: the last point whose price is
finite and greater than zero. It is the right edge of every window and never the
caller's clock; `referenceTime(prices, now)` reports its `timestamp` and
`ageMs = max(0, now − timestamp)`, so a head dated in the future reports an age of
zero and a lagging series is shown as lagging. `valueSeries` reports the same head
as `referenceTimestamp`; the series is read at it and `composePortfolio` composes
the breakdown at it, so the card, its rows and the warning populations name one
time (ADR-0034 §"The reference time is the head price point", ADR-0041).

**Range change** — the value at the head price point minus the value at the
window's first usable point. It is exact because it is a difference of the
integer `valueMinor` figures the series carries, whatever each point's own floor
was; `ALL` starts at the first event even when a price point exists earlier, and
the change is `null` when fewer than two usable points remain (ADR-0034,
`rangeChange` in `packages/core/src/accounting/valuation.ts`). It is not the
unrealised gain, which compares value with basis rather than two values. An
unexplained statement-lag exclusion is anchored at the latest acquisition time
of the source lots its FIFO draw consumes, not at the check's `checkedAt`: a
point before those lots were acquired keeps its point-in-time holdings, points
on or after the anchor count the excluded sats as not held, and refreshing only
`checkedAt` while the FIFO draw consumes the same lots leaves every point and
the range change identical, while `checkedAt` still bounds the final walk and
dates dormancy and warnings (ADR-0122).

## Basis and confidence

**Cost basis** — the fiat amount attributed to a lot of sats, carried in minor
units. On Home it is the converted basis sum in the display currency, with the
known/estimated split retained beside it (ADR-0107).

**Basis provenance** — how the basis is known: `recorded` (the source stated
it), `paired` (carried across a self-transfer), `estimated` (fair-market value
at receipt), `user` (entered by the user), or `unknown` (no value). The engine
never silently promotes an estimated basis to a known one (#30, #32).

**Derived estimate** — fair-market value the valuation strikes at read time for
a lot with no recorded basis: the nearest usable price-series point at or before
the lot's receipt, applied to its remaining sats, in the display currency. It is
struck directly in that currency and is never FX-converted, so its FX impact is
€0 (ADR-0107). For a candidate lot of an applied explained statement-lag
correction, the sats the correction's virtual outflow drew from exchange lots
with a recorded or stored basis instead carry that basis, converted once at the
drawn lot's acquisition-date FX rate; sats backed by null-basis exchange lots or
unbacked fall back to the receipt-date estimate. The candidate's carried and
fallback portions combine into one estimated figure, and a missing acquisition
rate or receipt price leaves the affected candidate `unknown` rather than a
partial figure (ADR-0136). It is
a value and never a provenance — no `LedgerEvent` is produced, no field on an
event is written, and nothing is persisted — so a receipt the producer wrote
keeps its `unknown` provenance and stays re-decidable, and a later pairing still
replaces it (ADR-0034, ADR-0027, #232, ADR-0136).

**Statement lag** — the interim state between a movement leaving a source and
the statement of record recording it: the log momentarily still shows the sats
at the sending source while the receiving wallet shows them again as a lot with
no known basis, so holdings double-count and per-source figures disagree until
the statement arrives. The statement-lag reading assumes the explained
difference is that movement and labels it statement-pending, with the check
date the label belongs to — without promoting the wallet lot's estimated basis
to known and without writing any provenance (ADR-0109). Its virtual outflow
reports the exchange-lot slices it drew; those slices are allocated across the
correction's candidate wallet receipts in acquisition order (ties by acquisition
event id) up to each candidate's remaining sats, and each candidate combines its
carried exchange-lot basis with receipt-date fallback for null-basis or unbacked
sats into one estimated figure (ADR-0111, ADR-0136). A candidate whose carried
basis needs a missing rate, or whose fallback needs a missing receipt price,
resolves `unknown` (ADR-0136). A difference no
explained subset accounts for is instead not counted: the source is counted
at the figure the exchange reported from the acquisition time of the oldest
source lots the exclusion's FIFO draw consumes, and the warning names the
uncounted sats until a statement or a fresh check explains them; it carries no
candidate lots and keeps the receipt-date estimate (ADR-0112, ADR-0122).

**Lot** — a parcel of sats with a single basis, and the unit the engine computes
holdings from. An `acquisition` and an `unknownBasisAcquisition` open one — the
latter with `basisMinor: null` when its `amountMinor` is null — and a
`selfTransferIn` that is unresolved (`pending`, `unpaired`, `dismissed`, or a
broken pair)
opens one with a null basis and `unknown` provenance; a validly paired
`selfTransferIn` and any `selfTransferOut` open none. A lot carries
`acquisitionEventId`, `acquiredAt`, `sourceId`/`sourceLabel`, the `sats` it opened
with, its `satsRemaining`, a nullable `basisMinor` and that basis's
`basisProvenance`; a lot whose remaining sats reach zero is closed and absent from
the result. A lot is a value computed from the log on every read, never a stored
record (ADR-0033 §"Opening a lot", ADR-0019).

**FIFO and the lot strategy** — `FIFO_LOT_STRATEGY` is the only strategy shipped:
a consumption draws the open lots in acquisition order — ascending `occurredAt`,
then id in UTF-16 code-unit order. A `LotStrategy` answers only *in what order*
lots are drawn, never *how much basis* a draw takes, which is the arithmetic
ADR-0033 §"Partial consumption" fixes, so a jurisdiction mandating another method
replaces the selection and nothing else. Every consumer of sats draws through the
same helper: a disposal, an `unpaired` outflow, a `disposed` outflow, a paired
movement and its fee
(ADR-0033 §"Consuming by a strategy", ADR-0010, ADR-0091).

**Cost-basis coverage** — `BasisCoverage`, the qualification a gain or a
realisation carries. `knownSats`, `estimatedSats` and `unknownSats` partition the
sats it qualifies — the holdings for the unrealised gain, and the sats a
realisation drew for its own `coverage` — and `knownBasisMinor` plus
`estimatedBasisMinor` is exactly the cost basis the figure subtracts. A lot is
**known** when its non-null basis comes from `recorded`, `user` or `paired`;
**estimated** when its non-null basis has the `estimated`
provenance, when a null basis has a usable price point at or before its
`acquiredAt` (the **derived estimate**; struck directly in the display currency,
never FX-converted), or when the lot is a candidate of an applied explained
statement-lag correction and combines carried exchange-lot basis (converted at
the drawn lot's acquisition date) with receipt-date fallback; and **unknown**
when its basis is null and no such point exists, when a statement-lag candidate
needs an acquisition rate or receipt price that is missing, or when a recorded
basis in another currency has no usable FX rate at
or before its acquisition date — that lot falls into the unknown population
rather than withholding the whole reading (ADR-0107, ADR-0136). A carried
statement-lag basis never promotes its candidate to known. Coverage is resolved
at read time by `resolveEstimatedBasis`: the estimate is a value, so no
provenance is written and no event is produced. A genuine zero basis
(`basisMinor: 0`) keeps its own provenance and stays inside the known total, and
a recorded zero carried from an exchange lot stays an estimated zero rather than
falling back; `0` and `null` are never conflated
(ADR-0034 §"The estimate is derived, never written", ADR-0043, ADR-0136).

**Unrealised gain** — the stack valued at the reference time minus its cost basis,
carried by `GainFigure`: `valueMinor`, `costBasisMinor` (known plus estimated,
including any exchange-lot basis carried to explained statement-lag candidates),
`estimatedBasisMinor`, `gainMinor` and `percent`. Since ADR-0107 it is struck in
the display currency — value minus converted basis — and splits into its BTC
component and FX impact, which sum to the total exactly; a mixed-currency log
no longer withholds it. It is absent as `gain: null` — never `−basis` and never
a zero — only when no usable price point exists, and it is a different figure
from the range change. Every converted figure in it is a display valuation, not
tax-grade.

**Realised P&L** — what a realising event's proceeds exceed, or fall short of, the
basis its drawn lots carried, carried by `Realisation`: `eventId`, `occurredAt`,
`sats`, `unbackedSats`, `proceedsMinor`, `currency`, `basisMinor`, `coverage`,
`currenciesPresent` and `gainMinor`. A `disposal` realises its gross `sats` at its
recorded `amountMinor`; an `unpaired` `selfTransferOut` realises its gross `sats`
with no recorded proceeds; a `disposed` `selfTransferOut` realises the same,
because a person's declaration reads it as a disposal (ADR-0091); a validly
paired outflow realises only its elected fee,
which is the tail of its gross draw; an acquisition, a pending outflow, an
unresolved inflow and a broken pair realise nothing. The basis is drawn through
`FIFO_LOT_STRATEGY` and ADR-0033's partial-consumption arithmetic — never a second
division — and a drawn lot with no recorded basis is estimated at ADR-0034's
derived estimate for the sats it gave up, struck directly in the display
currency. Since ADR-0107 the figure is struck in the display currency:
proceeds convert at the disposal event's date rate and each drawn lot's basis
at that lot's acquisition-date rate, so a currency mismatch between proceeds
and lots converts rather than withholding. Coverage
partitions the sats drawn, not the event's `sats`, so `knownSats +
estimatedSats + unknownSats` is the drawn figure and `knownBasisMinor +
estimatedBasisMinor` is the basis the gain subtracts; sats no lot explains are
carried as `unbackedSats` and no lot or basis is invented for them. `gainMinor`
is `null` — never a zero — when the event records no proceeds: no consideration
is invented for a fee, an unpaired outflow or a disposed outflow, and currency
mismatch no longer withholds the gain (ADR-0107 supersedes ADR-0088's
per-realisation verdict). A `0` basis keeps its
provenance and stays known, and a recorded `0` proceeds stays a figure (ADR-0088,
ADR-0033, ADR-0034, ADR-0043).

## Sources and custody

**Source** — the account data comes from: one object with a `kind` of `strike`,
`coinbase`, `wallet` or `manual` (#30, ADR-0023, ADR-0035). A Strike account may
hold an API key, statements, or both; those are feeds, not kinds. A `Source` is
not a discriminated union — the `kind` is a field. A `wallet` source records what
it received and what it spent: its stored outputs carry what became of each, and
its spend is one `selfTransferOut` per spending transaction (ADR-0036).

**Feed** — one intake through which data reaches a source: an API key, an
exchange statement, or a wallet descriptor. A feed is a property of what a
source received, not a kind. Any `strike` account may hold an API key and/or
statements (ADR-0023).

**Strike key** — the read-only Strike API key a `strike` account may hold, in one
of two states. The **session key** — also called the **live key**, a name for a
value the form holds and not for a key in use — is the value the intake keeps and
writes to no store: with the opt-in off nothing durable is written, and the value
lives in module scope for the rest of the session, kept for correction when the
submission fails and kept after it succeeds because it is what a check uses when
no key is stored (ADR-0047 §1, ADR-0085). The **persisted
key** is the row a person opts into keeping: the opt-in is one checkbox,
unchecked by default (`Sources.strikeKey.optIn`), and choosing it writes
`{sourceId, key}` into the `strike-keys` store — plaintext in IndexedDB, with no
application-level encryption — keyed by the source id, so an account holds at
most one key and a later save for it replaces the stored value, while an account
with no stored key reads `null` (ADR-0047 §2, §3). The stored value is read by
source id and never through a list: `readStrikeKey` is the only value access, in
`apps/web/src/lib/db/strike-key-repository.ts`, and the only bulk read,
`listStrikeKeySourceIds`, returns source ids carrying no value (ADR-0047 §4).
The copy tells the two states apart — `Sources.strikeKey.privacy`, "It is not
kept after this session", when the opt-in is off, and
`Sources.strikeKey.privacyStored` when it is on — and `Settings.strikeKey.action`
forgets every kept key without touching the account (ADR-0047 §7). A kept key
travels in a `.satbasis` backup payload as the `strikeKeys` member, and a restore
writes the rows back (ADR-0047 §10, ADR-0020, ADR-0021); `Settings.privacy.statement`
carries the statement about the kept key leaving the device, and what encrypting
the file protects is *Passphrase*'s to state. Neither state is a key in use by the app:
the value is never sent to `apps/api`, and the browser sends it to the party that
issued it alone, as the `Authorization` header of the two reads one check makes
(ADR-0047 §10, ADR-0085). The intake's length gate still refuses an obviously
truncated paste, and what proves a key is the host's answer to those reads, not
that gate. A Strike key is a feed of the account and never a `kind` of its own
(ADR-0023).

**Wallet** — a `Source` of kind `wallet`, described by a public descriptor and
its declared account type: native segwit (BIP84, `zpub`), nested segwit (BIP49,
`ypub`), legacy (BIP44, `xpub`) or taproot (BIP86, `xpub`). Watch-only: no
spending secret is ever held.

**Descriptor** — a public extended key (`zpub`, `ypub` or `xpub`) paired with
the declared account type that selects BIP84, BIP49, BIP44 or BIP86 derivation;
an `xpub` is accepted only after confirmation naming the declared type. Never
transmitted; address derivation is local.

**Utxo** — an on-chain output at an address the wallet controls, stored with what
became of it: its spend, the spending transaction's fee and the block it was
spent in (`packages/core/src/chain-state/row.ts`, ADR-0036). Also the producer of
on-chain ledger events: an output whose creating transaction is not a spend of
the wallet's own stored outputs and that matches no exchange withdrawal becomes
an unknown-basis acquisition; one that matches resolves the transfer pair,
decided by `produceWalletOutputDecisions` (ADR-0027). Candidacy uses the
transaction hash as its primary key: when the outflow's `txid` is non-null,
equal hashes make the output a candidate regardless of time and amount and
unequal hashes refuse it; when the outflow's `txid` is `null`, the symmetric
inclusive 24-hour window and 10 000-sat tolerance decide, beside the structural
exclusions and the exactly-one-candidate rule (ADR-0131).
An output of a transaction
in which the wallet spent its own stored outputs is a receipt only when the
candidate rule accepts one, so a change output writes nothing (ADR-0036). The
`unpaired` verdict for an outflow no completed search matches is ADR-0042's: the
accounting set — every non-`manual` source other than the outflow's own — is not
empty, and each of its members has reached past the outflow's window, an exchange
by its newest row and a wallet by stored address rows whose unused tails prove the
20-address gap on both chains, with its completion stamp at or after the window's
end; any candidate at all leaves it `pending`, and so does any unclaimed receipt
— a `pending` `selfTransferIn` with no recorded counterpart, or a re-decidable
`unknownBasisAcquisition` — inside the withhold band `[occurredAt, occurredAt +
withholdWindowMs]`, a whole multiple of the pair window (ADR-0090). A stored
`unknownBasisAcquisition` whose `basisProvenance` is `"estimated"` withholds the
verdict wherever its own confirmed output is still stored and structurally
candidate — not spent by the outflow's own transaction (`outflow.txid === null
|| output.spentByTxid !== outflow.txid`) and not the outflow's own net-shape
change output (`!isOwnOutputOfTheNetShape`) — past the pair window and outside
the tolerance, because the receipt still holds the same coins (ADR-0097). So
too does a re-decidable receipt that matches the outflow on amount —
`|movedSatsOf(outflow, feeReadingIds) − receipt.sats| <= toleranceSats`, with
the elected fee read once — however long ago it occurred and with no window
on its date: the withhold is a withhold and not a pairing, so a receipt
outside the 24-hour pair window holds the verdict `pending` without pairing
(ADR-0113) unless an equal non-null transaction hash makes it a candidate and
pairs it under ADR-0131's primary key. An `unpaired` row is not final for that
amount-matching case: a later statement-import or wallet-scan pass pairs a
sealed outflow again —
`isCandidate` admits `pending` and `unpaired`, both with
`pairedEventId === null` — under the same candidate match key: equal non-null
transaction hashes pair regardless of the bands, while a null outflow hash falls
back to the 24-hour `windowMs` and `toleranceSats` (ADR-0131), beside
the structural exclusions including ADR-0053's floor shape and the
exactly-one-candidate rule, so the unbounded-in-time wording of the withhold is
not carried over to the pairing itself (ADR-0113).
`paired`, `dismissed` (ADR-0089) and `disposed` (ADR-0091) never reopen on
this path, and a receipt with an asserted (`estimated`) basis (ADR-0093)
neither pairs through it nor counts in the amount-matching withhold
(ADR-0113). The pair window and tolerance are 24 hours and 10 000 sats,
confirmed by measurement at those widths (ADR-0098); the withhold band is
fourteen days, a chosen multiple of the pair window (ADR-0092, ADR-0098).

**Gap limit** — the walk over one chain of a wallet's addresses stops at the
first index at which **20 consecutive derived addresses are unused** (BIP44,
20). Without it, used addresses beyond a quiet stretch are silently missed. Each
chain's **depth** is a fact about that chain: its largest stored index plus one,
derived from the stored rows and never persisted, so a chain whose walk stopped
early starts its next press where it stopped rather than at a floor. A sync walks
the **refresh set** per chain — every stored address that is used, every hole (an
unused row below the highest used) and the tail from the highest used plus one
until twenty consecutive unused, which runs past the stored depth where the
stored tail is shorter than twenty — so it costs the wallet's usage rather than
its depth, and stored unused rows beyond that tail are not re-queried until a
person extends. An **extension** (the
press that was the deeper scan) derives and queries only `[depth, depth + 100)`
per chain, never an already-walked index, and a person may press as often as
they like: the range has **no ceiling**, so ten presses are ten batches rather
than one limit reported again (ADR-0084). The walk carries a gap state seeded
from the stored tail, so the 20-unused proof spans the batch boundary. Because
the gap and the batch differ, a finished walk
reports one of four outcomes: **complete** when the 20-address gap was proven; **limit reached,
boundary address used** when the batch stopped the walk on a used address; and
**limit reached, boundary address unused** when it stopped on an unused one.
The last two mean used funds may sit beyond the derived range, which is the
warning the scan reports. The fourth, **inconclusive**, is a walk that ended
before it reached either bound because an address the relay could not answer —
or the chain's own rows could not be written — stopped it: it names the rows the
walk committed and claims nothing about the addresses beyond the unanswered one,
which an extension re-asks (ADR-0078). Each chain is walked independently.

**Statement record** — what one landed exchange statement left behind: the file's
name, the dialect that parsed it, the instant it landed, the `{from, to}` bounds
of the rows it produced and every row it could not read, and nothing else. One
record per file, keyed by the account and the file name, so a re-import updates
it rather than adding a second (ADR-0075). It is provenance of a user action
rather than derived state: it travels in the backup, is replaced by a restore,
is untouched by deleting or reassigning an entry, and is removed with its
account. It stores no count — the entries an account holds today are derived from
the ledger and named apart from the file's own rows (ADR-0046).

**Statement format** — the dialect that parsed a landed file: `strike` for a
Strike account statement, `coinbase` for a Coinbase transaction-history export.
A fourth value a record declares is refused rather than defaulted (ADR-0035,
ADR-0075).

**Statement period** — the earliest and latest `occurredAt` among the rows one
statement produced — its events and its Strike deposits. It is `null` only when
no row carried a date, so a file of deposits alone is not a file that produced
nothing (ADR-0003, ADR-0075).

**Chain state** — the wallet's on-chain record as it was last observed: the
derived addresses of each wallet descriptor (`addresses`), the outputs the chain
reports at them (`utxos`) and the instant a walk last covered each chain's range
(`coverage`), stored per wallet, with an unused address kept because the gap is
measured in stored unused addresses. The addresses and outputs are derived from
the descriptor and the chain, while the coverage instant is the clock's and is
recorded rather than derived; chain state is never a balance source — holdings
are recomputed from the ledger event log — and it is excluded from a backup. It
is disposable: deleting it costs a rescan and never user data, and a restore
clears it rather than carrying it across (ADR-0026, ADR-0084).

## Demo and mocking

**MSW network mocks** — Mock Service Worker interception of network
boundaries only: requests the browser makes over HTTP are answered locally in
tests and isolated development. Local-first data is never HTTP-mocked; it is
seeded into a local store instead (ADR-0017).

**Demo seed** — the core fixture rows (`makeDemoLedgerEvents` /
`makeDemoSources` from `@satbasis/core/fixtures`) written into a local store
when mocking is enabled. The seed runs once per store: a demo-scoped seeded
flag, or both the ledger and source stores already being non-empty, skips it,
so a deletion survives within demo mode.

**Demo store** — the second, demo-named local database the shared singleton
opens when `NEXT_PUBLIC_API_MOCKING` is enabled, carrying the identical schema
ladder as the real store. Demo mode gains no banner, badge, or other visible
indication.

**Real store** — the existing named local database (`zk-sats`) the singleton
opens when mocking is disabled. It is neither read nor written while mocking
is enabled, and disabling mocking returns its rows untouched; no row is
copied or cleared in either direction when the flag flips.

The mocking flag is build-time: it is baked in when the app is built, so
enabling or disabling `NEXT_PUBLIC_API_MOCKING` takes effect only after a
rebuild. A runtime-only flip without a rebuild is unsupported.

## Backup

**Backup file** — an encrypted `.satbasis` file (legacy `.zksats` files still restore) holding the local ledger, its
transfer groups, its deleted entries' tombstones (with delete-captured
provenance at format version 5), its statement records,
deposits, sources (with their wallet descriptors and script types, admitting
`p2tr` from format version 7), the opt-in exchange keys and the preferences, and
never the price cache. The format version travels in the authenticated header,
so a v1 file (no groups), a v2 file (no tombstones), a v3 file (no statement
records), a v4 file (legacy tombstones without provenance), a v5 file (no wallet
script types, a restored wallet reading as native segwit) and a v6 file (wallet
script types that predate taproot) still restore, while a reader that predates
the tombstones refuses a v3 file, one that predates the statement records
refuses a v4 file, one that predates tombstone provenance refuses a v5 file,
one that predates wallet script types refuses a v6 file, and one that predates
taproot script types refuses a v7 file as `unsupported-version` rather than
strip the field (ADR-0020, ADR-0037, ADR-0062, ADR-0075, ADR-0128, ADR-0143,
ADR-0144); a build that predates a
`pairingStatus` value refuses an event carrying it at `ledgerEventSchema` rather
than stripping the claim (ADR-0062, ADR-0089, ADR-0091). The format version, KDF parameters
and export timestamp live in an authenticated header, so the file is
self-describing and the KDF cannot be downgraded (ADR-0020).

**Passphrase** — the user-chosen secret the backup key is derived from with
PBKDF2-HMAC-SHA256. It is never stored, rendered, logged or cached, and a
forgotten one cannot be recovered (ADR-0020).

**Restore** — replacing the seven carried local database stores (`events`,
`deposits`, `sources`, `strike-keys`, `transfer-groups`, `deleted-events`,
`statements`) from a `.satbasis` or legacy `.zksats` file in one transaction that also
clears the derived chain state and the reconciliation records the file does not
carry, after exporting the current data encrypted under
the passphrase that opened the file, and then applying the file's currency and
export time as the preferences. A restore replaces rather than merges, writes
only what the file carries, and the reported backup age is the file header's
export time (ADR-0021, ADR-0026). A landed restore — one whose swap committed —
ends the in-session undo window at the delete hook seam, clearing the snapshot
and its notice so a later undo press writes nothing; a restore that fails before
its swap leaves the window open, and a preference failure after the committed
swap still ends it (ADR-0100, ADR-0103, ADR-0129).

**Price cache** — the price series the relay answered, held on this device as one
row per currency: the points, the instant they were fetched and the timestamp of
the spot head the relay appended (`null` when it appended none). It is excluded
from a backup, emptied by delete-all, and left in place by a restore.

**FX cache** — the ECB daily reference rates (via Frankfurter) held on this
device, append-only: a refresh appends new business days and never rewrites a
cached date, so a rate an earlier reading froze an acquisition-date conversion
at cannot change under it. Like the price cache it is emptied by delete-all and
left in place by a restore (ADR-0080, ADR-0107).

## Ingestion

**Exchange statement** — the CSV an exchange account can export: Strike's
monthly account statement, or Coinbase's transaction-history export. It is a
delivery into that account's source. For Strike it is the ledger of record
(ADR-0002); importing a later statement adds no source (ADR-0023, ADR-0035).

**Import report** — the dialog's figure, and not the account's: the result of
parsing and merging a statement, reported as counts of
imported, skipped, updated and duplicated rows. A skipped row is one the import
did not take, for both reasons it counts: an unfinished status the parser could
not read, and an event id a `deleted-events` tombstone holds, which a re-import
passes over so a deleted entry stays deleted (ADR-0062). A row that produced no
event is classed by its reason code — an `unrecognisedAsset` row holds no
bitcoin, and every other code is not read — and the card counts the two classes
from the rows it renders rather than from a stored figure (ADR-0046). The UI
renders it (#30).

**Unrecognised row** — a source row that could not become an event, kept with
its line number, raw text and a reason code. Never dropped silently. A row whose
reason code is `unrecognisedAsset` is still one, reported as skipped rather than
unreadable (ADR-0045).

**Papaparse wrapper** — `packages/core/src/csv/parse-csv.ts`, the only module
that imports `papaparse` (ADR-0001).

**Pairing** — matching a `selfTransferOut` to the `selfTransferIn` that receives
it, or asserting that a set of outflows and inflows is one movement (a **transfer
group**). Persisted, not inferred at read time, so a later import cannot re-pair a
movement the user corrected (#30, ADR-0007, ADR-0037). A person pairs a pair
manually through the unfiltered pair-candidate set, or the wallet-output
producer pairs a confirmed wallet output with its single candidate (ADR-0027,
ADR-0131). Beside those rules, an automatic pass pairs a pending
`selfTransferOut` with a pending `selfTransferIn` carrying the same non-null
`txid` when each side has exactly one eligible counterpart for that hash and
`readMovement` accepts the pair, writing reciprocal `pairedEventId` values and
`updatedAt: now` after every statement import and every wallet batch that wrote
events, in one store transaction (ADR-0132). The pass has no band fallback for
a null hash, so null-hash flows stay pending for manual pairing, and it never
touches an `unpaired`, `dismissed`, `disposed` or already `paired` transfer, a
group member or a non-transfer event.

**Pairing status** — `pending` (no search completed, a completed search with an
unclaimed receipt inside its withhold band, a re-decidable receipt that matches
the outflow on amount however long ago it occurred (ADR-0113), a pending
transfer awaiting its unique non-null `txid` counterpart or left unmatched by
this pass, or a stored `estimated` receipt that
still holds the coins — its own confirmed output still stored and structurally
candidate, not spent by the outflow's own transaction and not the outflow's own
net-shape change output), `paired` (matched), `unpaired` (searched, no match),
`dismissed` (a person unlinked the pair), and
`disposed` (a person's claim that the outflow left their control, which no search
decided; ADR-0091). An imported transfer row is written `pending`,
because the mapping runs no counterparty search; it may become `paired` in the
same import when the statement supplies the wallet output's single candidate,
through ADR-0027's producer. The mapping writes no `unpaired`, while the wallet
receipt pass an import runs after the merge may, on any stored `selfTransferOut`
still `pending` with no recorded counterpart (`pairedEventId: null`) — including
one that import just wrote (ADR-0032, ADR-0042) — exactly as a scan's pass does. `paired` is also written when a person pairs the two; `unpaired` is
written when a completed search finds no match, no unclaimed receipt sits inside
its withhold band, no re-decidable receipt matches the outflow on amount
(ADR-0113), and no stored `estimated` receipt whose own confirmed output
is still stored and structurally candidate holds the coins (ADR-0042, ADR-0090,
ADR-0097). An `unpaired` row is not final for the amount-matching case: a later
pass that finds such a receipt pairs it again under the same candidate match
key — equal non-null transaction hashes pair regardless of the bands, and a
null outflow hash falls back to the bands (ADR-0113, ADR-0131).
`dismissed` is
written when, and only when, a person unlinks a paired transfer: both sides take it and
both `pairedEventId`s are cleared. No search produces it, so it is a person's
claim that the pairing was wrong rather than a search's outcome, and no producer
writes or re-decides it. The accounting reads it as provisional — no lot
consumed, the sats still counted, the `pendingOutflow` warning naming it — and it
is reversible where it was made: the pair panel still offers the row, so a manual
pair writes `paired` again while the group panel refuses it (ADR-0089). `disposed`
is written only by a person's declaration on a `pending` outflow with no link, and
a manual pair reverses it (`paired`), while no producer and no re-import writes or
re-decides it (ADR-0014, ADR-0091). A **group member** reads
`paired` with a null `pairedEventId`, and the group carries the membership; that
row is read as part of its movement, not as a broken pair (ADR-0037). An
ambiguous hash or a refused movement leaves every candidate `pending`; a
null-hash transfer stays `pending` unless the manual pair or the unchanged
wallet-output producer pairs it (ADR-0132). See ADR-0007, ADR-0022, ADR-0027,
ADR-0032, ADR-0037, ADR-0042, ADR-0089, ADR-0091, ADR-0113 and ADR-0132.

**Reconciliation** — checking the imported ledger against an independent source
to confirm flows. A reconciliation record is not a ledger event (ADR-0003). The
one this app runs today is a wallet's own: every stored output the producer
should have decided carries a `linkedEventId` that resolves to a stored event or
to a `deleted-events` tombstone, and an output the producer's own rules leave
undecided is reported as `walletUnlinkedOutput` (ADR-0077). The check is per
output, never a chain total against a ledger total, because a spend's change
writes no receipt (ADR-0036) and the two totals would disagree on ordinary data;
it compares only the outputs the walk stored, so a walk that stopped at its
address limit is not claimed complete (ADR-0031). The app runs a second one: a
`strike` account's open-lot sats against the host's own BTC figure, `current`
plus every open Stack, with the deposit records joined on the exchange-side id
(ADR-0085). Neither check is a ledger event and neither rewrites one (ADR-0003).

**Strike reconciliation record** — what one check of a `strike` account found:
the instant, the app's open-lot sats, the host's `current`, `pending`,
`reserved`, `outgoing` and `available`, the Stack `{name, sats}` pairs and each
`COMPLETED` deposit's `{id, amount, currency}`. One row per account, keyed by the
source id and replaced by each check, holding nothing a visit can derive and
nothing derived from the key; it is not carried by a `.satbasis` file, so a restore
clears it (ADR-0003, ADR-0046, ADR-0085).

**Re-import merge** — matching an imported event to a stored one by id and
applying only its source-owned fields. A merge whose source-owned fields are all
unchanged is a duplicate, not an update (ADR-0014).

**Source-owned field** — a `LedgerEvent` field whose truth belongs to the
source, so a re-import overwrites it with the incoming value: `occurredAt`,
`settlementCurrency`, `sats`, `feeSats`, `description`, `externalId`, `txid` and
`amountMinor` (ADR-0014).

**Local-owned field** — a `LedgerEvent` field whose truth belongs to the user or
the engine, so a re-import never overwrites it: `type`, `classification`,
`basisProvenance`, `note`, `counterparty`, `pairingStatus`, `pairedEventId` and
`updatedAt` (ADR-0014), plus `sourceId` and `sourceLabel`, which move together
and which three writers set — the Strike import that records the event
(ADR-0023), the producer, for a wallet's output (ADR-0027), and the person, when
Activity reassigns the entry to another stored account (ADR-0057). No later
import or pass rewrites the pair: a re-import merges only source-owned fields,
and a wallet pass that finds the row it wrote carries the stored pair rather than
reclaiming it (ADR-0057).
