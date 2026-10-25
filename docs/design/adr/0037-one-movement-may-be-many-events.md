# ADR-0037: One movement may be many events

- Status: Accepted
- Date: 2026-10-24
- Issues: #244. Adds to: ADR-0004, ADR-0006, ADR-0007, ADR-0014, ADR-0019,
  ADR-0020, ADR-0021, ADR-0027, ADR-0033, ADR-0034, ADR-0035. Narrows two
  ADR-0033 clauses and three ADR-0036 clauses **by name** (below); neither earlier
  record is edited. Files #248 and #249 for the two gaps it withdraws, and
  withdraws the Coinbase Wallet handoff as unfounded rather than deferring it.
  Records that #244's acceptance criteria 2 and 9 are overtaken by the issue's own
  What-to-build paragraph.

## Context

ADR-0033 built the lot engine on a movement of exactly two events: "a pair is
valid only when both rows are transfers … one `selfTransferOut` and one
`selfTransferIn` … the pair is one movement", and `pairedEventId` is one nullable
id, so the link is 1:1 by construction. Every producer emitted that shape — a
statement row is one movement, a wallet receipt is one output.

A consolidation is not that shape. Fifteen withdrawals from an exchange into a
self-custody wallet, then two sends of the whole balance on to a hardware wallet,
leave fifteen outflows and two inflows of one movement in between. No 1:1 pair
exists at any amount; the amounts balance only in aggregate. Left as it is, the
log double counts: a `pending` `selfTransferOut` opens no lot and consumes
nothing (ADR-0033), so those sats are still held, while the unpaired destination
receipt opens a null-basis lot with its own sats. Same coins, counted twice.

There was a second hole in the same place. `pairLedgerEvents` checked only that
both rows were unpaired transfers; it checked neither direction nor amount, so a
5 000 000-sat outflow could be paired to a 1 000 000-sat inflow and 4 000 000 sats
would vanish with no error.

The issue left its own balance rule and its ADR-0036 handoff to a person, and both
were answered on 2026-10-24 before the change was planned:

- **The fee residual.** An assertion whose inflows exceed the outflows' net is
  refused on both paths; a shortfall is accepted, consumed on the movement,
  reported as `feeResidualSats`, and never written as a fee.
- **The scope.** This change delivers whole-event groups only. The three
  ADR-0036 clauses that handed partial pairing, transaction-level fee
  conservation and the Coinbase Wallet import to #244 are withdrawn: the first
  two become #248 and #249, and the third is unfounded.

This record is what the change owes for both answers, and for the arithmetic the
issue states.

## Decision

### A movement is n outflows and m inflows

A **transfer group** asserts that a set of whole `selfTransferOut` rows and a set of
whole `selfTransferIn` rows are one movement. The general validity rule replaces
ADR-0033's pair-validity sentence:

```text
sum(inflow.sats) <= sum(outflow.sats - min(outflow.feeSats ?? 0, outflow.sats))
```

with equality the ordinary case and the shortfall decided below. A pair remains
valid as the `n = m = 1` case, so the 1:1 path stays and is not replaced. A group
asserts movement only: it never retypes a member, never writes a fee event, and
never realises anything.

Membership is a sum over **whole** members. A member carries no amount, so a
portion of an outflow cannot be placed, and a group has no nesting: a group is
not a member of a group. `pendingOutflowSats` keeps ADR-0033's gross reading and
is not netted by a group.

### The rule is directional, and an excess is refused

The assertion is refused — on the group path and on today's 1:1 path — when

```text
sum(inflow.sats) > sum(outflow.sats - min(outflow.feeSats ?? 0, outflow.sats))
```

and the message names the exact difference, `sum(inflow.sats) -
sum(outflow.sats - feeSats)`, in sats. `readMovement` is that rule: one function,
consulted by `pairLedgerEvents` and `groupLedgerEvents` alike, so the sats-creating
hole `pairLedgerEvents` left open closes at the seam rather than in the panel.

A refusal writes nothing: no event, no group, no partial pairing, in one
transaction. The lots and the holdings after a refused assertion are identical to
those before it, and the panel shows the difference rather than treating the
refusal as a fault.

The fee is bounded by its outflow's `sats` (`min(feeSats ?? 0, sats)`), as ADR-0033
already states for a `paired` outflow: a schema-legal `feeSats` greater than
`sats` moves nothing and consumes the whole gross as the fee.

### A shortfall is accepted, consumed, and named `feeResidualSats`

An assertion whose inflows fall short — `sum(inflow.sats) < sum(outflow.sats -
feeSats)` — is accepted and saved. An unrecorded fee is a real state of statement
data: ADR-0035 makes `feeSats` `null` on a Coinbase row because the dialect has no
sats-fee column, and ADR-0027's tolerance reads a `null` fee as 0, so the outflow
side overstates by exactly the fee the source never reported.

The shortfall is consumed on the movement exactly as ADR-0033's `paired
selfTransferOut` row already consumes `feeSats`: each group outflow draws its gross
`sats` at its own source, the inflows take the slices that fill them, and the
remainder is consumed with its basis. Nothing is realised, no proceeds are
invented, and no holding is retained at a source. Holdings therefore fall by the
group's gross outflows and rise by the placed net.

It is reported on the **group's own summary** as

```ts
type MovementSummary = {
  groupId: string;
  outflowSats: number;        // sum of the members' gross sats
  outflowNetSats: number;     // sum of sats - feeSats
  inflowSats: number;         // sum of the members' sats
  feeResidualSats: number;    // outflowNetSats - inflowSats, never negative
  feeResidualBasisMinor: number | null;
};
```

computed from the members and the draws on every read, never stored — so a
member's source-owned re-import (a corrected fee, say) changes the figure without
a group migration, and two reads of one log agree.

The name is `feeResidualSats`, not `unexplainedSats`: it is a fee-shaped
consumption, and the record states what the events could not assert and the group
does.

### The residual's basis is the tail of the draw

A group with `feeResidualSats` `> 0` consumed the last drawn sats of its movement,
and the residual's basis is the basis of those sats, in draw order. No second rule
and no new arithmetic: each residual slice's basis is ADR-0033's
`floor(basis × take / quantity)` of the drawn piece it came from, summed over the
residual slices. A pro-rata split is rejected — it needs a second floor-division
rule over the whole draw, and it can charge the residual's basis to an outflow
whose fee was recorded.

`feeResidualBasisMinor` has four readings. `feeResidualSats`, and how many of
those sats the draw actually placed, select between them:

- `feeResidualSats === 0` — the movement balances; there is no residual, so there
  is no residual basis. The field is `null` and describes nothing.
- `feeResidualSats > 0` and every residual slice carried a basis — the field is
  the integer minor units consumed. `0` is a genuine zero basis, distinct from
  "no basis".
- `feeResidualSats > 0` and the draw placed fewer residual sats than the
  residual — the field is `null`. An outflow can exceed what its source held at
  that point in the log, which is the state ADR-0033's `unbackedSats` exists for
  and is ordinary when the ledger starts mid-history; those sats were never drawn
  from a lot, so there is no basis to report for them, and `0` would assert a
  recorded zero basis for sats that had none.
- `feeResidualSats > 0` and any placed residual slice carried no recorded basis —
  the field is `null`. A figure is not reported as fully based when part of it is
  not, which is ADR-0033's null-versus-zero rule; the based part stays in
  `totalBasisMinor` and the unbased part in `unknownBasisSats`' accounting through
  the lots it came from.

It is **never** written onto any event's `feeSats`. That field is an observation of
a source — ADR-0035's "the producer never invents a fee" — a re-import writes what
the dialect says and would erase the assertion, and it would silently change the
per-event `sats - feeSats` net that ADR-0033's lot arithmetic reads.

### The allocation order, and why determinism is a contract

Outflows draw in ascending `occurredAt`, then `id` compared in UTF-16 code-unit
order (`<`/`>`, never `localeCompare`). The drawn slices fill the inflows in the
same total order, each inflow taking slices until its `sats` is full. A slice
crossing an inflow boundary is divided by ADR-0033's own floor rule, applied once
more: the moved portion of a drawn piece has basis `M = floor(A × m / q)` for
drawn basis `A`, drawn sats `q` and moved sats `m`, and each destination takes
`floor(M × p / m)` for its `p` sats, with the last destination taking the
remainder so `sum(placed) == M`. The fee keeps `A − M`, exactly as the pair path
already does. Integer at every step, no float, no `Math.round`, and no basis is
re-derived from a total.

The order is a contract because lots are derived on every read: two machines
holding the same log must derive the same lots, the same placement and the same
`feeResidualSats`.

An inflow whose `occurredAt` precedes its funding outflow is legal and common —
statement timestamps and on-chain times disagree. Nothing is placed at an inflow's
position in the walk; the outflow places the sats at its own position, so holdings
are deliberately short until the outflow's `occurredAt`, which is what the log's
own timestamps say.

### The stored group, and how a member reads

Groups live in their own Dexie store, `transfer-groups`, not in a field on the
members. The record is:

```ts
type TransferGroup = {
  id: string;                  // makeLedgerEventId("transfer-group", member ids)
  createdAt: number;
  updatedAt: number;
  outflowEventIds: string[];   // in the movement's total order
  inflowEventIds: string[];    // in the movement's total order
  redecidedInflowIds: string[]; // inflows this group wrote from an unknownBasisAcquisition
};
```

A member reads `pairingStatus: "paired"` with `pairedEventId: null`, and the group
carries the membership. That reading is what ADR-0033's pair-validity sentence
cannot express, and it is the one shape the record has to distinguish: a `paired`
row with a null `pairedEventId` that belongs to an applicable group is read as part
of its movement, not as a broken pair, and it is absent from
`brokenPairEventIds`. A `paired` row with a null `pairedEventId` that belongs to no
applicable group keeps ADR-0033's broken-pair reading unchanged.

Nothing else changes on a member: its `type`, `sats`, `feeSats`, `occurredAt`,
`externalId`, basis and source pair are untouched, and no per-member amount is
written anywhere.

### A group record that does not apply is read as not applying

A pure function over the log is total (ADR-0033). A group whose member id is absent
from the log, whose member is not a transfer, whose member is repeated, which puts
the same event on both sides, whose member another group already claims, whose
member is `paired` by a non-null `pairedEventId`, or whose sums are in excess, does
not apply: it throws nothing, consumes nothing, and leaves its members on the
reading they would have without it. Groups are tried in ascending `createdAt`, then
`id`, so which of two groups claiming an event applies is deterministic.

### Grouping re-decides a destination receipt

A destination wallet's receipt is an `unknownBasisAcquisition` until
`produceWalletOutputDecisions` matches it to a pending outflow inside the
automatic window. A group is the same match asserted by a person, so it takes the
producer's own re-decision path: a receipt that still satisfies `isReDecidable`
(the producer's own untouched receipt) is **replaced in place** — same `id`, same
`externalId`, same base fields — by a `paired` `selfTransferIn` with a null
`pairedEventId`, and the grouped outflows become `paired` in the same write. The
group records which inflows it re-decided, so ungrouping can restore exactly those
to the receipt shape. A receipt the user valued or classified is not re-decided.

A later wallet scan or statement import finds the event at the same outpoint id
and writes nothing (ADR-0027's existing-event rule, ADR-0032), so an import cannot
undo a group.

### Ungrouping is total, and unlink dissolves a pair only

Ungrouping restores every outflow to `pending` with `pairedEventId: null`, restores
each re-decided inflow to the `unknownBasisAcquisition` it was at the same `id`,
returns every other member inflow to `pending` — a grouped inflow that read
`paired` with a null `pairedEventId` was never a pair, so that is the state it
belongs to once the group is gone — deletes the group row, and leaves nothing
else behind. A scan afterwards reproduces the same event ids (ADR-0014), so
ungrouping is not a data loss.

`unpairLedgerEvent` dissolves a pair only: it keeps its `unpaired` reading, writes
no group, and never touches a group member. A group is dissolved only by
ungrouping. The Activity unlink affordance calls ungrouping for a group member and
`unpairLedgerEvent` otherwise.

### What an `unpaired` outflow means in a group's neighbourhood

An `unpaired` outflow is a disposal (ADR-0007, ADR-0033) and is never a group
member; no group write writes `unpaired`. A group's `pending` outflow becomes
`paired` with a null `pairedEventId`; ungrouping returns it to `pending`, not to
`unpaired`, because no completed counterparty search occurred. An `unpaired`
outflow beside a group is an unrelated disposal and changes no group figure.

### What #244 delivers, and what ADR-0033 loses, named

This change delivers **whole-event groups only**. Two ADR-0033 clauses are
narrowed by name and ADR-0033 is not edited:

- **§"A paired transfer is one movement"** — the pair-validity sentence "a pair is
  valid only when both rows are transfers, both carry `pairingStatus: "paired"`,
  and each names the other in `pairedEventId`, one `selfTransferOut` and one
  `selfTransferIn`" describes the `n = m = 1` case and no longer the only valid
  movement. The arithmetic in that section — the outflow draws its gross `sats`,
  the first `sats − feeSats` is re-homed with its basis, the rest is consumed as
  the fee, the inbound side opens no lot — is inherited untouched and generalised
  to n and m by this record.
- **§"A broken pair is read as pending"** — a `paired` row with a null
  `pairedEventId` is broken unless it is a member of an applicable group. The list
  of brokenness causes keeps its other members, and the totality rule is unchanged.

ADR-0033's consequences stand: bills of lots are derived on every read, the
floor-and-residual rule is a money decision inherited here, and a corrupt row must
not blank the portfolio.

### What ADR-0036 loses, named

ADR-0036's Non-goals hand three items to #244. In ADR-0036's own pattern — narrowed
by name, the earlier record not edited — this record withdraws all
three of them:

- **"Pairing a spend with its own change (a partial outflow) is #244's many-to-many
  group."** Not delivered here; it is **#248**. A partial outflow needs a
  per-member amount, and ADR-0036 decided that a spend's change writes no receipt,
  so a whole-event group has no change event to hold.
- **"Conserving one transaction across many events — a cross-wallet co-spend's fee
  counted once, and a movement spanning two descriptors — is #244's."** Not
  delivered here; it is **#249**. Same cause: it needs a transaction-level fee
  attributed once across the events it wrote, which is not a sum over whole
  members.
- **"Importing the Coinbase Wallet app as a source is #244's case."** **Withdrawn
  as unfounded, not deferred.** The premise in #244's Context — "a self-custody
  mobile wallet exposes no account descriptor" — is false in practice: a BIP39 seed
  imported into any BIP84 wallet yields an account `xpub`/`zpub`, which
  `packages/core/src/wallet/descriptor.ts` already accepts and the existing
  descriptor form already takes. There is no gap and no ticket. The only residual —
  a wallet that is not BIP39/BIP84, such as multisig or a non-standard derivation
  path — is already refused by #244's own Out of scope.

#248 and #249 carry acceptance criteria, an out-of-scope section and the
`needs-triage` marker, because each reopens a decision ADR-0036 took and reopening
one is a maintainer's call, not an implementer's.

### #244's acceptance criteria 2 and 9 are overtaken

The issue's What-to-build paragraph decides the balance rule: an excess is refused
and a shortfall is accepted and reported. Acceptance criterion 2 ("a group whose
`sum(sats − feeSats)` does not equal the inflows' `sum(sats)` is refused") and
criterion 9's "refuses to save a group that does not balance" are the loose
restatement of that paragraph, and they are **overtaken by it**. The review judges
them decided, not unmet: the rule the code implements is the What-to-build rule,
and only the excess direction is refused. The fixture the issue's Fixtures section
names as "a 1:1 pair that does not balance" is the excess direction, which is
refused; the accepted direction is covered by a shortfall fixture added here.

### Storage and the backup

A group store is a new store, so `apps/web/src/lib/db/client.ts` declares schema
version **5** through a named constant, repeats version 4's stores unchanged, adds
`transfer-groups`, and `docs/design/schema-versions.md` gains its row (ADR-0019).
The migration test opens a version-4 database, writes a row to every store version
4 declared, reopens at the current schema and asserts every row survives and the
new store exists and is empty.

The `.zksats` payload carries the groups, so the backup format version moves to
**2**. A version-1 file still restores, with no groups: the format version is bound
into the AAD (ADR-0020), and restore accepts 1 and 2. Restore replaces events,
deposits, sources, strike-keys and groups in one transaction, and drops any group
from the file whose members the same file does not carry, so no restore writes a
group naming an event it did not write (ADR-0021).

## Consequences

- A consolidation keeps its basis: the destination receipts open no null-basis lot
  for sats a group placed, `unknownBasisSats` falls by the placed inbound sats, and
  no sats are counted twice.
- `pairLedgerEvents` refuses a sats-creating assertion instead of silently losing
  the difference. A refusal is the empty result the caller already handled; the
  panel embeds the difference `readMovement` names.
- Every consumer of `computeLots`, `valueSeries` and `unrealisedGain` passes the
  groups explicitly, so a new read path cannot forget them and silently fall back
  to the double count this record removes.
- `Lots` gains `movements`: one summary per applicable group, in ascending
  `createdAt` then `id`, so the residual is visible wherever lots are read.
- Grouping is a person's assertion only. No heuristic, no amount-only match, and
  ADR-0027's 24 h / 10 000 sats window is unchanged; grouping is offered only
  where a single counterpart cannot balance the row.
- The Activity field list and the glossary move **Self-transfer**, **Pairing**,
  **Pairing status**, **Fee**, **Source** and **Utxo** to agree with the code, and
  the glossary's "a partial pairing, which #244 owns" points at #248.

## Non-goals

- **Pairing a spend with its own change** — **#248**.
- **Conserving one transaction across many events** — **#249**.
- **The Coinbase Wallet import** — withdrawn as unfounded; no ticket.
- **Inferring groups** — only a person knows which sends are one movement, and a
  wrong automatic group would move basis with no trace of the guess.
- **A group of groups, or a chain of three or more legs** — a movement is not
  nested.
- **Per-member amounts, and any change to `pendingOutflowSats`** — membership is a
  sum over whole members.
- **Editing ADR-0033 or ADR-0036** — the log is append-only; this record narrows
  them by name.
- **Realised P&L, a disposal's proceeds, FX conversion, reconciliation against a
  source-reported balance, per-source import reporting** — #224, #223, #163 and
  #162 own them.
