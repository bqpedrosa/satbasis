# ADR-0050: A movement's remainder is unplaced, and one transaction's fee is read once

- Status: Accepted
- Date: 2026-11-08
- Issues: #346, which implements #339. Adds to: ADR-0046.
- Supersedes, by name and clause, eight things in five earlier records, none of
  which is edited:
  - ADR-0037 §"A movement is n outflows and m inflows" and §"The rule is
    directional, and an excess is refused" each state the validity formula with a
    per-outflow operand, `sum(outflow.sats - min(outflow.feeSats ?? 0,
    outflow.sats))`. That operand is replaced by the movement's **elected fee**,
    below. The rest of both sections stands.
  - ADR-0037's Context bullet "**The fee residual.**" states that a shortfall is
    "reported as `feeResidualSats`, and never written as a fee". The shortfall is
    still accepted, consumed and never written as a fee; the name it is reported
    under is `unplacedSats`.
  - ADR-0037 §"A shortfall is accepted, consumed, and named `feeResidualSats`" —
    its heading, its `MovementSummary` block's two field names, and its
    justification "The name is `feeResidualSats`, not `unexplainedSats`: it is a
    fee-shaped consumption". The arithmetic, the consumption and the "never
    written onto any event's `feeSats`" rule stand.
  - ADR-0037 §"The residual's basis is the tail of the draw" — the two field
    names `feeResidualSats` and `feeResidualBasisMinor` wherever that section
    states its four readings. The rule, the four readings and their arithmetic
    stand under `unplacedSats` and `unplacedBasisMinor`.
  - ADR-0036 §"The identity is wallet-scoped" — "A cross-wallet co-spend
    therefore writes one outflow per wallet, each carrying that transaction's
    fee, so the fee is counted twice across the two. Conserving one transaction
    across many events and its fee arithmetic is #244's", and §Non-goals' bullet
    "**Conserving one transaction across many events** — a cross-wallet
    co-spend's fee counted once, and a movement spanning two descriptors — is
    **#244**'s". The **write** both clauses rest on stands: the scan still stores
    the transaction's `spentFeeSats` on every row the spend touched, and the
    producer still writes the transaction's whole fee on each outflow it writes.
    What is superseded is reading that fee on each event.
  - ADR-0027 §"Candidate selection and the two parameters"'s "**Tolerance, net
    of fees**" bullet states the rule with a per-outflow operand,
    `|(outflow.sats − (outflow.feeSats ?? 0)) − output.valueSats| <=
    toleranceSats`. That operand is replaced by the outflow's **moved sats**
    under the elected fee, below: `|movedSatsOf(outflow,
    feeReadingOutflowIds(events)) − output.valueSats| <= toleranceSats`. A
    co-spend's non-elected outflow is therefore compared at its gross `sats`
    with no fee subtracted. The window, the `null`-fee reading, the claim order
    and the provisional `windowMs` and `toleranceSats` stand.
  - ADR-0033 §"`feeSats`" states, in its table row for a `paired`
    `selfTransferOut` and in the sentence "The sats placed with a counterparty
    are therefore `sats − feeSats`", that a paired outflow moves
    `sats − feeSats`. Under the election the outflow that reads its
    transaction's fee moves `sats − feeSats`, and every other outflow of that
    `txid` moves its gross `sats`. The rest of the section — gross `sats` on
    every outflow, the rows for `disposal`, `unpaired`, `pending` and
    `acquisition`, the `null`-counts-as-zero reading, and the bound of a fee
    greater than its `sats` — stands.
  - ADR-0040 §"The derivation is one function, and it holds the arithmetic"'s
    restatement of the candidate rule, "it accepts a candidate only when the
    recorded `sats`, less the fee, is within its tolerance of an output's
    value". It states ADR-0027's per-outflow operand and is replaced by the same
    elected fee; the identity, the four rule steps and the version-6 upgrade
    stand.

## Context

Two defects share one seam, the movement reading in
`packages/core/src/ledger/group.ts`.

The first is a name that lies. `MovementReading` carried `feeResidualSats`, and
`MovementSummary` carried `feeResidualSats` and `feeResidualBasisMinor`, for
sats that left a wallet and reached no destination the log records. The Activity
screen rendered the figure as **"Unrecorded fee consumed"** and as "The movement
consumes {sats} sats with no recorded fee". A wallet spending 500 000 sats with
300 000 to a recorded destination, 195 000 to an address never imported and a
5 000 fee had a 195 000-sat payment to someone else reported to its owner as a
fee. ADR-0037 chose the name deliberately, on the reading that the remainder is
a fee-shaped consumption; the reading is what #339 reverses. The remainder is
what the log does not say, not what the chain charged.

The second is a fee read as often as an event. `chain-state/wallet-spend.ts`
writes a transaction's whole fee onto each outflow it writes, because the
identity is wallet-scoped (ADR-0036): a transaction spending at two watched
sources writes two events, each carrying the same fee. `readMovement` summed
`outflow.sats - feeSats` over its outflows, so a movement holding both events
subtracted the fee twice and refused a movement that balances. ADR-0036 stated
the consequence and deferred it to #244; #339 decided it.

## Decision

### A transaction reads its fee once, at its first outflow

A **transaction** is one on-chain transaction, identified by `txid`. It may write
several ledger events at several sources, it owns exactly one fee and one set of
outputs, and it is neither a ledger event nor a movement. An event whose `txid`
is `null` belongs to no transaction.

One pure function, `feeReadingOutflowIds`, decides which outflow of a transaction
reads its fee: the outflow first in `compareLedgerEvents` order — `occurredAt`,
then `id` compared in code-unit order — among the events the caller holds, and
only among **outflows**. Every other outflow of that `txid` reads none, so its
moved sats are its gross `sats`. An outflow whose `txid` is `null` always reads
its own fee. A `selfTransferIn` is never elected: a destination receipt carries
no fee, and a cross-source co-spend's receipt shares the spending `txid`.

The fee a movement reads on an elected outflow stays ADR-0033's
`min(feeSats ?? 0, sats)`. The validity rule therefore reads:

```text
sum(inflow.sats) <= sum(outflow.sats) - sum(elected fee)
```

**The election is per movement, not per log.** The events a caller holds are what
it elects among: a group validation elects among its own outflow members, a
`readMovement` call among the members it was given, a 1:1 pair among its one
outflow, and the two producer comparisons among `options.events`' outflows. The
walk's placement for a group member takes the moved figure the group's own plan
computed, so the summary a movement reports and the lots it places describe the
same figure.

The heading speaks of the reading a movement reports and does not bound the
producer. `produceWalletOutputDecisions` and `produceUnpairedOutflowDecisions`
are handed a log rather than a movement's members, so both of their comparisons
elect across every outflow in `options.events`: a candidate is measured at the
figure the producer's own set elects, whatever movement that outflow is later
read in. The election is per caller, and the producer's caller is the whole log
it holds.

The price is recorded rather than hidden: a transaction whose outflows sit in two
movements is charged its whole fee once in each. This change takes no fee-splitting
rule — pro-rata, a floor, a remainder or a tie-break — so there is nothing to
split it by, and a later rule needs a decision of its own.

### The remainder is named for what it is

`MovementReading` carries `unplacedSats`; `MovementSummary` carries
`unplacedSats` and `unplacedBasisMinor`. The figures and their derivation are
ADR-0037's unchanged — `outflowNetSats - inflowSats`, and the four readings of
the basis:

```ts
type MovementSummary = {
  groupId: string;
  outflowSats: number;        // sum of the members' gross sats
  outflowNetSats: number;     // sum of sats - the elected fee
  inflowSats: number;         // sum of the members' sats
  unplacedSats: number;       // outflowNetSats - inflowSats, never negative
  unplacedBasisMinor: number | null;
};
```

`feeResidualSats` is **removed**, not redefined and not kept at zero: an alias
would leave two names for one figure, and ADR-0046 refuses a figure the reading
already holds. For the same reason the placed amount gains no `placedSats`
beside `inflowSats`.

The rationale is #339's: a shortfall is sats that left a wallet and reached no
destination the log records. Calling it a fee asserted a cause the events do not
carry, and the Activity screen shipped that assertion to the person reading it.
The four readings of `unplacedBasisMinor` are ADR-0037's, under the new name:
`null` when `unplacedSats` is 0; the draw's basis when every residual slice
carried one, with a genuine `0` staying `0`; `null` when the draw placed fewer
residual sats than the remainder; `null` when any placed residual slice carried
no recorded basis.

### The copy and the specification say "unplaced"

`Activity.group.unplaced` and `Activity.group.unplacedBasis` replace
`Activity.group.feeResidual` and `Activity.group.residualBasis`, and
`Activity.group.residual` states sats that left the wallet and reached no
destination the log records, alleging no fee. `Activity.group.outflows`
("Outflows, net of fees") stays: it describes the outflow net, where the fee
genuinely is subtracted. The Activity field list and the glossary move to the new
names in the same change.

### Nothing is stored

No Dexie version is appended (ADR-0019), no backup format version moves
(ADR-0020), no amount is written on a member and no stored event is rewritten.
The fee is still stored on each outflow the scan or the producer writes; what
changes is how many of those stored fees a reading consumes. A backup written
before this change restores into it and reads the same figures.

## Consequences

- A transaction that spends at two watched sources is conserved as one movement.
  `apps/web/src/lib/db/wallet-spends.test.ts` writes the two outflows of a
  cross-descriptor co-spend, and its C5 case reads them with a 99 000-sat receipt
  sharing the `txid` and asserts `unplacedSats: 0` over `outflowNetSats: 99_000`.
- The election is decided, per criterion, by
  `packages/core/src/ledger/group.test.ts` — "reads one fee for a transaction
  with two outflow events", "elects the first outflow of a transaction and leaves
  the other its gross sats", "reads each outflow's own fee when its transaction is
  null", and "lets no receipt read the fee of the transaction it shares".
- The walk reads and places the same figure, and the movement reading agrees with
  it: `packages/core/src/accounting/group-movement.test.ts`, "a transaction that
  writes two outflow events".
- Both producer comparisons read the elected fee:
  `packages/core/src/chain-state/produce.test.ts`, "matches a co-spend's later
  outflow on its own sats, subtracting no fee", and
  `packages/core/src/chain-state/produce-unpaired.test.ts`, "compares a co-spend's
  later outflow at its gross sats".
- A transaction whose outflows sit in two movements is charged its whole fee once
  in each. That is deliberate, it is the price of electing within a movement, and
  no figure a single movement reports is consumed twice: in the ordinary shape,
  where every outflow of a transaction sits in one movement, the fee is consumed
  exactly once.
- `pnpm typecheck` is the oracle for the removal: every consumer of
  `MovementReading` and `MovementSummary` was updated rather than cast.

## Non-goals

- **A fee-splitting rule** — pro-rata, a floor, a remainder or a tie-break — for a
  transaction whose outflows sit in two movements. This record states the
  consequence and takes no rule.
- **A stored amount on a member, one outflow in two groups, one summary per
  destination** — ADR-0037's scope, unchanged.
- **A `placedSats` field beside `inflowSats`** — ADR-0046 refuses it.
- **A Dexie version, a backup format bump, or a migration of a stored group.**
- **A duplicate source already written over one descriptor** — that is #345.
- **Extending the supersession to ADR-0036's "A spend's change writes no receipt"**
  and the glossary sentence that twins it. ADR-0040 already made that sentence
  false and owns it; this record does not widen its own subject.
