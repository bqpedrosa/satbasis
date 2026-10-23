# ADR-0034: A stack is valued from the log in exact floor minor units

- Status: Accepted
- Date: 2026-10-23
- Issues: #227, #224, #228, #229, #230, #223
- Reads: ADR-0004 (core is pure), ADR-0006 (domain schemas live in core),
  ADR-0007 (`pending` is provisional, `unpaired` is a disposal), ADR-0022 (an
  inbound Strike row is a `pending` `selfTransferIn`), ADR-0027 (a pair is both
  sides `paired`; the re-decision guard; Q2's currency sentence),
  ADR-0033 (lots are read from the event log)
- Narrows: ADR-0027 Q2's closing sentence, to the persisted `amountMinor`
- Supersedes: none

## Context

`packages/core/src/accounting/` holds the two halves of the accounting engine.
ADR-0033 wrote the first: `computeLots` turns a `LedgerEvent` log into the open
parcels of sats the stack is made of. #227 writes the second: the figures the
Home card reports — the value series, its range change, the unrealised gain, the
estimated basis and its coverage — and #228 derives the portfolio snapshot from
them, #229 renders the card and #230 the breakdown. Every figure those tickets
report inherits this record.

The ticket asked for `valueSeries(lots, prices, range)` and
`unrealisedGain(lots, price)`, and neither can deliver the behaviour the same
ticket states. A `Lots` is the open lots at the end of the log: it carries no
holdings history, so a value curve cannot be read from it, and no
`settlementCurrency`, so a currency comparison cannot either. A single price
cannot satisfy "the nearest series point at its receipt time". The shape of the
money arithmetic, the estimate's currency and the comparability gate were
equally unstated, and the corpus pointed both ways: #224's decision 3 says the
estimate is struck in the display currency while ADR-0027 Q2 says an event is
valued in its own `settlementCurrency`.

Those questions were put to the maintainer and answered on 2026-10-23. This
record is the answer, and #227 implements it. Nothing here re-opens a criterion
the ticket or ADR-0033 holds.

## Decision

### The event log is the input, and the reading exists once

In `packages/core/src/accounting/`, exported through the module's `index.ts` and
the `@zk-sats/core` barrel, alongside `computeLots`:

```ts
valueSeries(events, prices, range): PortfolioValuation
unrealisedGain(events, prices): UnrealisedGain
rangeChange(series, range): Change | null
resolveEstimatedBasis(lots, prices): ResolvedBasis
referenceTime(prices, now): PriceReference | null
```

`valueSeries` and `unrealisedGain` take the event log, because holdings over time
are ADR-0033's reading applied to the log's prefixes. `PortfolioValuation`
carries the `PortfolioValueSeries`/`PortfolioValuePoint` the contract already
defines, the reference timestamp, the holdings at the reference, the change and
the comparability verdict. It introduces no new money shape: `PortfolioValuePoint`
is the contract's, and its `valueMinor` is an integer.

`Lot` and `Lots` keep exactly ADR-0033's shape. Nothing is added to either: no
holdings history, no step series, no `settlementCurrency`. An estimate is a value
computed on read, never a field on a lot.

ADR-0033's opening, consuming and moving step exists once. The per-event walk,
the draw, the fee rule, the floor-and-residual rule and the movement live in an
internal `walk.ts` that both `computeLots` and the valuation share, so holdings
at a point are ADR-0033's arithmetic and not a second implementation of it. The
check is a test, not a promise: the head point's holdings equal the sum of
`satsRemaining` over `computeLots(events).lots`, for the committed golden
fixtures and for the seeded randomised property logs.

### One money rule: quantise the rate, floor in `BigInt`

The price a `PriceSeries` carries is a float in major units. It is quantised once,
at the series' edge, to an integer minor-unit rate per bitcoin:

```text
rateMinor = Math.round(price × 10 ** minorUnit)
valueMinor = floor(sats × rateMinor / 100_000_000)
```

`minorUnit` is the display currency's own minor-unit exponent — 2 for `USD` and
`EUR`, which is every currency `SUPPORTED_CURRENCIES` can hold. The division is
evaluated in `BigInt`, so no double ever holds or rounds a fiat amount, and
`Math.round` appears only on the rate, never on an amount. The rounding happens
before any fiat figure exists.

The direction is **floor**, following ADR-0033's precedent for a basis rather
than introducing a second rule for a fiat figure in one package. The accepted
cost is a systematic understatement bounded by one minor unit per figure; it is
recorded here so it is not rediscovered as a defect. Each point is computed
independently of its neighbours: no residual is carried between points, which is
what lets the same figure appear whether the series was built over the whole
range or a sub-range. The range change is still exact, because it is a difference
of the integers the series carries: its endpoints reproduce it by construction,
whatever each point's own rounding was.

Every figure the module returns is a safe integer. The contract returns
`number`, so a valuation whose fiat figure would exceed
`Number.MAX_SAFE_INTEGER` is outside this record's domain: the stack is then
larger than a double can hold exactly, and no rounding rule here can repair that.

### The estimate is derived, never written

An unknown-basis lot — `basisMinor: null` — takes fair-market value at its receipt
time from the nearest usable series point **at or before** `acquiredAt`, on its
`satsRemaining` rather than its opening `sats`, by the same rule as any other
figure:

```text
floor(satsRemaining × rateMinor(at or before acquiredAt) / 100_000_000)
```

It is tagged `estimated`. Value and estimate therefore cannot disagree by a minor
unit, which is what makes the gain a difference the user actually made. When the
series does not reach back to the lot's `acquiredAt`, the lot receives no estimate
and is reported as unknown-with-no-estimate; it is never zeroed and never given a
later point.

`resolveEstimatedBasis(lots, prices)` returns the resolved lots and the coverage,
and `unrealisedGain` consumes that result, so a caller reads the coverage #228
needs without recomputing anything. It copies its input and mutates nothing.
Coverage distinguishes three populations, in sats and in basis:

| Provenance | Classification | Basis counted |
| --- | --- | --- |
| a non-null basis from `recorded`, `user` or `paired` | known | its `basisMinor` |
| a non-null basis from `estimated` | estimated | its `basisMinor` |
| a `null` basis with a usable point at or before `acquiredAt` | estimated | the estimate |
| a `null` basis with no such point | unknown | none |

The three sats populations partition the holdings, and known plus estimated basis
is exactly the basis the gain subtracts. A genuine zero basis (`basisMinor: 0`)
keeps its own provenance and stays inside the known total; `0` and `null` are
never conflated.

The estimate is a value and never an event. No write path exists: the module
returns values only, no `LedgerEvent` is produced, and no provenance is
persisted. ADR-0027's re-decision guard treats a written provenance as the user
having spoken, so the receipt stays re-decidable, exactly as #224 decision 3 and
#232 require.

### The reference time is the head price point

The right edge of every window is the head — the last usable price point — never
the caller's clock. `referenceTime(prices, now)` returns its `timestamp` and its
`ageMs = max(0, now − head)`, so a lagging series is shown as lagging rather than
presented as current. The age is clamped at zero when the head lies in the future.
`valueSeries` reports the same head as `referenceTimestamp`, so the series and
its age cannot name different points.

The left edge is the later of the window start anchored at the head and the first
event's `occurredAt`; `ALL` starts at the first event even when a price point
exists earlier. A point before that boundary is absent. An empty log yields an
empty series and no reference. Unusable price points (`≤ 0` or non-finite) are
skipped, as `computeChange` already skips them; no synthetic point is emitted at
the left edge, and a skipped point contributes neither a zero value nor a
failure. With no usable price point the engine reports no reference, no age, no
value and no gain — never a zero value and never a gain of `−basis`.

Both halves of the gain describe the stack at the reference. The value is the
head point's, and the basis is the lots open after the log's prefix at the head,
read with the whole log's pairing evidence: a `pairingStatus`/`pairedEventId` is a
fact of the row, not a discovery at the reference, so a pair whose counterpart is
later is still one movement when an earlier prefix is valued. An event after a
lagging head is not in the basis while its absence is in the value, and when the
head is at or after the last event the two readings coincide.

### Comparability is one log-wide verdict

Comparability reads the `settlementCurrency` of **every event in the log**, not
only of the events backing the open lots' basis. AC 6 says "a log whose settlement
currencies differ", and a rule that inspected only surviving lots would let a log
that is not comparable by its own terms report a gain. The conservative reading
is the one that cannot silently overstate.

The verdict is a discriminated result, not a boolean:

```ts
type Comparability =
  | { kind: "comparable" }
  | {
      kind: "notComparable";
      displayCurrency: Currency;
      currenciesPresent: string[];
    };
```

A log whose currencies are all the display currency is comparable; a log naming a
currency no price series can hold — `settlementCurrency` is a free string while
`PriceSeries.currency` is `USD | EUR` — is not comparable, and the verdict carries
the currencies present so the card can name them rather than assert a bare
refusal. #228 composes its flag from this verdict rather than inventing one at the
seam.

`notComparable` withholds the unrealised gain, and the estimated-basis total with
it because that total is the figure the gain subtracts from. It withholds nothing
else: the value series, the range change, the holdings and the coverage pair still
report, since none of them subtracts one currency from another.

### No FX

Nothing here converts. Another currency is another price pair, and #223 owns the
display-currency-versus-basis-currency decision. A differing currency is refused,
never converted, and no conversion export, cross-currency rate or second price
pair exists in the module.

### ADR-0027 Q2 is narrowed, not edited

ADR-0027 Q2 closes with:

> #32 values each in the event's own `settlementCurrency`, not the preference
> current at estimation time.

That sentence was written about the persisted `amountMinor`. This record narrows
it to exactly that: a receipt's stored basis stays denominated in the currency
chosen at creation and is never rewritten, and that is what comparability is
measured against. It does not reach the derived estimate, which is struck in the
display currency — the series' currency — because #224 decision 3 and this ticket
both say so, and the epic is the current authority. ADR-0027 is append-only and is
not edited; this record names the narrowing so the log carries it.

## Consequences

- Every figure is derived from the log and the injected series on every read. No
  store, Dexie version, repository port, route, screen or backup member is added,
  and nothing is fetched: the price series is an argument, never a request
  (#101 owns the cache).
- The floor rule understates each figure by at most one minor unit. The coverage
  pair qualifies the gain rather than presenting it as complete, and
  unknown-basis sats are visible instead of being counted as zero.
- Value and estimate share one rule, so a gain computed over them is a difference
  the user actually made rather than an artefact of two roundings.
- The quantisation and the floor direction are money decisions the whole product
  inherits: changing either is a new ADR, not an edit, and the committed golden
  fixtures with their expected outputs pin both, together with the head-holdings
  invariant that ties valuation to ADR-0033.
- The comparability verdict is the engine's, so #228's currency flag and #229's
  copy read one answer instead of composing a second.
- The record takes number 0034 and supersedes nothing. It reads ADR-0004,
  ADR-0006, ADR-0027 and ADR-0033, and it names #223 as the owner of the
  display-currency-versus-basis-currency decision.
