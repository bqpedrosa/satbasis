# ADR-0027: A wallet's outputs become ledger decisions

- Status: Accepted
- Date: 2026-10-20
- Issues: #183, #179, #33, #32, #185, #200
- Supersedes: ADR-0007's Consequences that "Transfer pairing (#33) owns the
  `pending` -> `paired`/`unpaired` transition"; ADR-0015's Decision clause that
  the heuristic "lands with #33", its
  `findTransferPairs(events, { windowMs, toleranceSats })` shape, and its
  "pairing decisions that `pairLedgerEvents` applies", and its Consequences that
  "#32 must not rely on `unpaired` being produced until #33 writes it";
  ADR-0022's Decision sentence assigning ADR-0015's Decision and Consequences —
  `findTransferPairs`, the amount tolerance, the time window and the
  `pending → paired`/`unpaired` transition — to #33, and its sentence that
  `unpaired` remains the value #33's heuristic will write. What ADR-0015 keeps is
  its calibration — the window and tolerance stay provisional until #33 has real
  data — and the `unpaired` writer moves to #200 (Q3). ADR-0007's definitions of
  the three statuses stand; only its Consequences' assignment of the transition
  to #33 is overtaken, `paired` landing here and `unpaired` with #200.

## Context

#179's cold-wallet scan stores what the chain reported: a `ChainStateUtxo` per
output, keyed per wallet, carrying the outpoint, its value and — once confirmed
— its block height and block time (ADR-0026). The ledger is still written only
from the Strike CSV, so the outputs a wallet holds never reach it. #183 asks for
the rule that decides what each output adds, as a pure function over the stored
outputs and the event log, so #185 can write the receipts without owning any
matching logic and #184 can scan without producing events.

Four documents constrain the rule. ADR-0007 makes a `selfTransferOut`
`pending` until a counterparty search completes, `paired` when it moves lots and
realises nothing, and `unpaired` when a completed search found nothing; a
`selfTransferIn` is the event an inbound receipt takes. ADR-0015 fixes the
pairing shape as a pure function returning decisions, with an ambiguous candidate
set leaving the outflow `pending`, and leaves its window and tolerance
provisional until #33 has real data. ADR-0022 records that pairing links transfer
variants only, so an `unknownBasisAcquisition` written for an outpoint can never
pair with the outflow a later statement import brings — the same coins read as an
acquisition on one side and a disposal on the other, with no user action able to
undo it. ADR-0014 makes identity `hash(namespace, externalId)` and forbids a
re-import from re-deciding a pairing.

Three questions the design left open were answered by the maintainer on
2026-10-20, and this record is written to those answers: whether the producer may
re-decide a receipt it wrote before its withdrawal was imported (Q1), which
`settlementCurrency` a wallet-produced event carries (Q2), and whether this
change ever writes `pairingStatus: "unpaired"` (Q3).

## Decision

### One pure function, returning decisions

`produceWalletOutputDecisions(options)` in
`packages/core/src/chain-state/produce.ts`, exported through the module's
`index.ts` and the `@zk-sats/core` barrel, is the producer. It is synchronous and
pure: it reads no clock (`now` is a parameter, as `pairLedgerEvents` already
takes one), no randomness, no storage, the DOM or the network. Its inputs are the
stored outputs, the event log, the wallet's `id` and `label`, the
`settlementCurrency` the caller is creating under, `windowMs`, `toleranceSats`
and `now`.

One pass covers **one wallet's rows**: `outputs` are only ever the rows whose
`walletId` is `options.wallet.id`, and the caller fetches them by that key. The
function does not check it, because a second wallet over the same descriptor is
a second pass rather than a wider call — that pass sees the first pass's event at
the shared id and yields no second creation. A mixed array would label another
wallet's outpoint with the named wallet's `sourceId`/`sourceLabel`, and the
first-writer rule makes that permanent, so the precondition is part of the
contract rather than a filter.

It returns `WalletOutputDecision[]`:

```ts
type WalletOutputDecision = {
  output: ChainStateUtxo;
  receipt: UnknownBasisAcquisitionEvent | SelfTransferInEvent;
  outflow: SelfTransferOutEvent | null;
  action: "create" | "replace";
};
```

`output` is a copy of the row the decision came from, and `receipt` and
`outflow` are new values; no input is mutated. `outflow` is non-null exactly when
the receipt is a `selfTransferIn`, and `action` is `"replace"` only for Q1's
re-decision. The caller (#185) upserts every event a decision names by its `id`
and records `linkedEventId = decision.receipt.id` on the row. `decision.output`
is the only link back to the input; this function never reads or writes
`linkedEventId`, so a link names an event only once the caller wrote one.

The shape is this record's, not ADR-0015's: the producer's inputs are the stored
outputs and the log, and its decisions are applied by the caller's upsert by `id`
rather than through `pairLedgerEvents`. `pairLedgerEvents` can apply neither
case — it requires both events to be transfers with a null `pairedEventId`, so it
cannot create the receipt here and cannot replace Q1's
`unknownBasisAcquisition`. The outcome still equals what it produces for two
pending transfers, which is why a decision states the outcome rather than an
instruction to pair. ADR-0015 keeps only the calibration of the two parameters:
they stay provisional until #33 has real data, and the `unpaired` writer moves to
#200 (Q3).

### The mapping

A **confirmed** output is one whose `blockHeight` and `blockTime` are both
non-null. `0` is a real block height and a real timestamp, never a sentinel.

| Output | Event at `hash("wallet", "txid:vout")` | Candidates | Decision |
| --- | --- | --- | --- |
| `blockHeight` or `blockTime` null | — | — | none |
| confirmed | absent | 0 | create `unknownBasisAcquisition` |
| confirmed | absent | 1 | create paired `selfTransferIn`, update the outflow |
| confirmed | absent | ≥ 2 | none; the outflow stays `pending` |
| confirmed | present, not re-decidable | — | none; the stored event is untouched |
| confirmed | present, re-decidable | 0 | none; the receipt stays as it is |
| confirmed | present, re-decidable | 1 | replace the receipt in place, update the outflow |
| confirmed | present, re-decidable | ≥ 2 | none; nothing is deleted |
| any | the outpoint was already decided in this pass | — | none |

- **An unmatched confirmed output is one `unknownBasisAcquisition`.** `sats` is
  the output's `valueSats`, `feeSats` is `null`, `occurredAt` is the stored
  `blockTime` with no arithmetic, `externalId` is `${txid}:${vout}`, `txid` is
  the row's, `sourceId`/`sourceLabel` are the wallet's, `settlementCurrency` is
  the caller's, `description`, `note` and `counterparty` are `null`, and
  `updatedAt` is `now`.
- **A matched confirmed output is a paired `selfTransferIn`.** Its `sats` is the
  output's `valueSats`, never the withdrawal's, so the fee stays visible on the
  outflow; `feeSats` is `null` for the same reason the unmatched receipt leaves
  it null — the arrived value carries no fee, and the withdrawal's fee stays on
  the outflow — `description`, `note` and `counterparty` are `null` because no
  copy is invented for a chain observation; `occurredAt` is the block time;
  `pairingStatus` is `"paired"` and `pairedEventId` is the outflow's id. The
  same decision updates the outflow: `pairingStatus` becomes `"paired"`,
  `pairedEventId` becomes the receipt's id, every other field is preserved and
  `updatedAt` becomes `now`. No second event is created for the outflow.
- **An ambiguous output writes nothing.** Two or more candidates leave the
  outflow exactly as it was — `pending`, with no `updatedAt` write — and produce
  no receipt. Nothing records the ambiguity, so a later pass re-evaluates it when
  the candidate set changes. The count is over the candidates still available:
  an outflow an earlier output already claimed is not one, so an output whose
  plausible set shrank to a single unclaimed withdrawal pairs rather than
  dropping a real received output.
- **An unconfirmed output writes nothing.** Its date would move when the block
  lands, and the ledger has no delete path to fall back on, so the event cannot
  be written and later corrected. A transaction in the mempool is counted by the
  scan and not posted to the ledger.

### No basis is written

The producer never values a receipt: `amountMinor` is `null`,
`basisProvenance` is `"unknown"` and `classification` is `null`, never `0`.
Valuing here would couple chain ingestion to the price provider and hand #32's
engine its own input; a transfer has no basis field at all (ADR-0012), so "no
basis" is absence on the `selfTransferIn`.

### Identity, and two wallets over one descriptor

`LEDGER_EVENT_ID_NAMESPACE` gains `wallet: "wallet"` beside an unchanged
`strikeCsv: "strike-csv"` — an id namespace is fixed forever. A receipt's id is
`makeLedgerEventId("wallet", `${txid}:${vout}`)` (ADR-0026's identity), so two
sources added from one descriptor compute the same id for one outpoint. The
producer emits at most one decision per outpoint id per pass; the row first in
the pass order carries it, and the other yields nothing. `sourceId` and
`sourceLabel` are local-owned and set once, by the writer that records the
event — ADR-0023's rule for an imported statement, widened by this record to a
wallet's producer and sharpened in the glossary — so the first writer decides
them and no later import or pass rewrites the pair.

"A decision set covers every confirmed output at most once" also means no
decision proposes creating an id the log already holds: presence in the log at
the outpoint's id is what "the event already exists" means, not a non-null
`linkedEventId`.

### Candidate selection and the two parameters

A candidate is an event in the input log with `type: "selfTransferOut"`,
`pairingStatus: "pending"` **and** `pairedEventId: null`. An `unpaired` or
`paired` transfer is never a candidate, so a scan cannot undo a pairing or the
value `unpairLedgerEvent` writes when a user unlinks one. The outflow's source is
not part of the test.

Both parameters are measured between the outflow's `occurredAt` and the output's
`blockTime`, in epoch milliseconds (ADR-0026):

- **Window** — symmetric and inclusive:
  `|outflow.occurredAt − output.blockTime| <= windowMs`. Symmetric because a
  Strike row's time is the statement's time for a send and can be recorded
  slightly after the block; a strictly forward window would miss real pairs.
- **Tolerance, net of fees** — inclusive:
  `|(outflow.sats − (outflow.feeSats ?? 0)) − output.valueSats| <= toleranceSats`.
  A `null` fee counts as zero and an explicit `0` is a real fee that subtracts
  nothing; the producer never invents a fee.

Nothing else matches. `txid`, `externalId`, `description` or `counterparty`
equality neither adds nor removes a candidate; the two parameters are the rule.
Core holds no fallback: the caller passes the values. The provisional values are
`windowMs = 86_400_000` (24 h) and `toleranceSats = 10_000`, named here and
awaiting calibration against real statements in #33 (ADR-0015).

**Claim order.** The pass walks the confirmed outputs ascending by `blockTime`,
then by `id` in code-unit order (never `localeCompare`), so the same input set in
any array order yields the same decisions. An outflow that a decision pairs is
claimed for the rest of the pass. When one outflow is a candidate for more than
one output, the first output in that order pairs and each later one takes its
ordinary no-candidate outcome — an `unknownBasisAcquisition` when it has no event
yet, the existing-event rule when it does. The displaced output is a real
received output that is not the transfer, so the ledger must hold it as a receipt
rather than drop it (ADR-0022's accounting reading). It is never a second
pairing.

### Q1 — the producer re-decides its own untouched receipt

A pass can run before the statement row for the matching withdrawal is imported.
Without a repair, that outpoint keeps an `unknownBasisAcquisition` beside a later
`pending` `selfTransferOut` forever: pairing links transfer variants only, and
`classifyLedgerReceipt` turns a receipt into an `acquisition`, never a transfer.
That is ADR-0022's double count — the same coins read as a disposal on one side
and an acquisition on the other — and no user action can undo it.

So a pass may replace a receipt **the producer itself wrote and nobody has since
touched**, when exactly one candidate withdrawal now exists. The guard is exact:

- The only re-decidable event is the one at
  `makeLedgerEventId("wallet", `${txid}:${vout}`)` whose `type` is
  `"unknownBasisAcquisition"`.
- "The user has spoken" is exactly a non-null `amountMinor`, a
  `basisProvenance` other than `"unknown"` (in particular `"user"`, and equally
  an `"estimated"` value #32 wrote), or a non-null `classification`. Any of those
  and the output is skipped. A non-null `note` or `counterparty` alone is not a
  decision about what the receipt was: it is preserved and does not block the
  re-decision.

The replacement keeps the stored `id`, `occurredAt`, `sats`, `feeSats`,
`description`, `note`, `counterparty`, `externalId`, `txid`, `sourceId`,
`sourceLabel` and `settlementCurrency`; it gains `pairingStatus: "paired"` and
`pairedEventId` = the outflow's id; it sets `updatedAt` to the pass's `now`; and
it drops `amountMinor`, `basisProvenance` and `classification`, which ADR-0012's
transfer shape has no place for. The same decision updates the outflow per the
matched case — one decision set, no second receipt. The result parses as a
`selfTransferIn`, so a further pass sees a transfer at that id and emits nothing:
the re-decision is idempotent and never flips back.

**The reading of AC 6 this requires.** AC 6 says an existing event is skipped and
its fields are never rewritten. Read as an absolute it would forbid Q1's repair
and make the double count permanent. It is read as the skip rule protecting an
event **once the user has spoken, or once it is not the producer's own untouched
receipt**. The only write this change makes to a receipt-shaped event is that
replacement; the outflow update is the pairing write AC 2 asks for.

A replacement is not a re-import merge (ADR-0014): no source row arrived, the
identity is unchanged, and the producer is completing a pairing it could not make
earlier. The distinction matters mechanically as well as conceptually —
`mergeImportedEvent` returns `changed: false` when the stored and incoming types
differ, so the replacement has no path through `mergeImportedEvents`; the caller
must upsert by `id`, and #185 must not route a decision through that merge.

There is no delete path. An untouched receipt whose output now has two or more
candidates yields no decision: the receipt stays as it is and the outflow stays
`pending`. That is the only answer consistent with both "an ambiguous match
writes nothing" and the function's inability to withdraw an event.

**Warning for #32.** The guard treats `basisProvenance: "estimated"` as "the user
has spoken". If #32's engine persists an estimate onto an unknown-basis receipt,
the repair window closes at the first valuation, and an output scanned before its
statement import keeps its double count. #32 should estimate in memory, or
re-check re-decidability before persisting. No production code writes `estimated`
today, so the guard cannot fire wrongly now; if #32 chooses to persist, revisiting
this guard is a person's decision under Q1, not something a later change may
assume.

### Q2 — the currency is chosen once, at creation

A wallet-produced event's `settlementCurrency` is the currency preference in
force when the receipt is created: the caller passes the preferences store's
`currency`, whose default `"USD"` lives in `apps/web/src/lib/currency.ts` and not
in core, and the event stores it. It is the only value at the seam, and it is
what #32 will estimate in, so `amountMinor` is never denominated in a currency
the event does not name. It never changes after creation: a later preference
change rewrites no past receipt, and Q1's replacement preserves the value the
receipt already carries. Two receipts created under different preferences keep
their own values, and #32 values each in the event's own `settlementCurrency`,
not the preference current at estimation time.

### Q3 — this change writes no `unpaired`

A pending outflow with no candidate stays `pending`; no `unpaired` branch,
parameter or decision exists here. `unpaired` is a completed search's verdict
(ADR-0007), and this pure function has no evidence that a search completed:
#200 owns that writer and carries the evidence — a completed scan per wallet
source at or after `outflow.occurredAt + windowMs`, a walk that ended `complete`
(a `limit reached` walk is not evidence either way), and at least one wallet
source. Until #200 lands, #32 must not read a `pending` outflow as a disposal.

### The name

The operation is **the producer**, and what it returns are **decisions**. The
issue's "reconcile" is used in that sense — reconciling the ledger against the
chain — and is not the glossary's **Reconciliation**, which checks the ledger
against an independent source such as `/v1/deposits`.

### Assumption recorded

The `"wallet"` id namespace has exactly one writer today: this producer. A future
manual or import path that wrote an `unknownBasisAcquisition` under a
`makeLedgerEventId("wallet", …)` id would make the producer rewrite an event it
did not write, so such a path must either not use this namespace or revisit the
guard.

## Consequences

- `packages/core` holds the mapping, its tests and its decision type; no store,
  API route, backup payload member or UI is added, and core stays pure (ADR-0004,
  CONTRIBUTING §5.1). Nothing calls the producer yet: #185 writes the decisions,
  #184 scans, #186 renders the wallet.
- The window and the tolerance stay provisional until #33 has real data; both are
  parameters with no core default.
- An output scanned before its statement import is repaired in place on a later
  pass, with the same id, date, source and currency, provided the user has not
  valued or classified it in the meantime.
- `docs/design/glossary.md`'s **Settlement currency** entry is sharpened: for a
  receipt whose basis is estimated, it names the currency the estimate is
  denominated in, because no fiat was paid at receipt. The value is still chosen
  once, at creation, and is a property of the event thereafter.
- `docs/design/adr/` is a protected path: the diff that adds this record pauses
  for a maintainer's approval, which is where Q1–Q3 are approved.
