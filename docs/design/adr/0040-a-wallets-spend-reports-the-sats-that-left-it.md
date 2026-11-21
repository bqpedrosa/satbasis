# ADR-0040: A wallet's spend reports the sats that left it

- Status: Accepted
- Date: 2026-10-26
- Issues: #264. Supersedes two clauses of ADR-0036 by name, and nothing else in
  it: §"One spending transaction is one movement"'s `sats` sentence ("`sats` the
  sum of that wallet's stored outputs the transaction spent") and §"A spend's
  change writes no receipt"'s candidacy sentence ("is a receipt candidate only
  when ADR-0027's candidate rule accepts one"). Adds to: ADR-0004, ADR-0007,
  ADR-0014, ADR-0019, ADR-0020, ADR-0021, ADR-0026, ADR-0027, ADR-0033,
  ADR-0037, ADR-0038. Defers three residues to #265, #266 and #267.

## Context

#243 made a watched wallet's spend one ledger outflow, and ADR-0036 fixed its
`sats` as the sum of the wallet's stored outputs the transaction spent: the value
of the coin, not of the movement. For a spend that pays a counterparty and
returns the rest as change, that figure is the whole input — so ADR-0027's
candidate rule never matched the destination, whose value is
`sats − feeSats − change`, and the outflow could not pair. The row appeared in
Activity as an outflow of the full coin, the change was held at the spending
wallet with no receipt, and the payment was never placed.

The figure also reached the receipt pass the other way. With the coin's value on
the outflow, the change output was a candidate only when it happened to land
within ADR-0027's 10 000-sat tolerance of the coin's value — which is why
ADR-0036's "a spend's change writes no receipt" held in practice and why its own
wording needed the candidate rule to enforce it. A figure that pairs the
destination makes that coincidence the ordinary case: for a spend of 10 000 sats
or less the change is always inside the band, so a change could take the
destination's receipt and the pair would be the wrong one.

#264 was answered before it was planned. What the figure is, which shapes keep
today's one, how a stored row is corrected, and what a correction may not do were
all decided by a person; this record is what the change owes for those answers.

## Decision

### The figure is the sats that left the wallet

A confirmed spend of the wallet's stored outputs writes one `selfTransferOut`
whose `sats` is

```text
sum(this wallet's stored rows the transaction spent)
  − sum(this wallet's stored outputs of the same transaction)
```

and whose `feeSats` remains the transaction's fee (ADR-0036 §"The fee is an
observation on the row"). For a spend that sends part of a coin to another
location and returns the rest, the figure is the destination plus `feeSats`, so
ADR-0027's candidate rule accepts the destination receipt at zero distance and
the pass pairs them. The change's sats and basis stay held at the spending
wallet, which is ADR-0036 §"A spend's change writes no receipt" unchanged: the
change never left, and no receipt is written for it.

Two shapes keep today's gross figure, `sum(spent rows)`, by decision rather than
by coincidence.

- **A pure self-spend.** A transaction whose every output is this wallet's own
  stored output is a self-transfer, not a spend with change, and it keeps the
  gross figure because for that shape `gross − feeSats` is exactly the
  destination receipt, so the gross figure is the pair's other half and the shape
  pairs.
- **A derivation below zero.** When the subtraction above would be negative,
  `sats` is the sum of the spent rows and `feeSats` is unchanged. The rows in
  hand then say the wallet took more in than it paid out in that transaction: a
  net-inbound co-spend, or a spend whose `spent` side is incomplete.

The floor lives in the one shared derivation, so the producer and the version-6
upgrade cannot disagree about it. The residue — a below-zero derivation keeps the
gross figure and is not reported — is #266.

### The shape is an identity over the rows in hand

Neither the producer nor the upgrade sees another party's outputs: a wallet's
chain state is its own outputs and what became of them (ADR-0026, ADR-0038). "A
transaction whose every output is this wallet's own stored output" is therefore
observable in the rows only as the value identity

```text
sum(own outputs of the transaction) = sum(spent rows) − feeSats
```

and that identity is the shape test: when the wallet's own outputs account for
every sat the transaction produced, no value left the wallet. The same identity
makes both shapes of the figure fall out rather than be special-cased — an
all-own-outputs transaction whose inputs include a foreign party's sats sums to
more than the wallet spent, so the subtraction is negative and the floor keeps
the gross figure; a spend with change sums to less and nets.

**The record's bound.** A cross-party co-spend in which the foreign input's value
equals the foreign-paid output's value also satisfies the identity, so such a
spend reads as a self-transfer. A spend whose outputs are not all the wallet's
is already outside this change — a co-spend with a party the user never imported
is #248's — and no chain read inside the pass or the upgrade could see it. #248
and #266 are where that shape's correct reading lives.

### An own output is never a receipt candidate for the net shape

The rule is one sentence: an own output of the spending transaction is never a
receipt candidate for a `wallet-spend` outflow of the **net** shape.

- It remains a candidate for the **self-transfer** shape, whose gross figure
  pairs it by the identity above — that is why a pure self-spend keeps today's
  candidacy unchanged. The **floor** shape keeps it too: the rule filters the net
  shape alone, a floor figure *is* today's gross figure, and #266 owns it.
- The test is the derivation's shape read from the rows in hand, never the stored
  `sats`. A pre-version-6 gross row that the upgrade will rewrite is already
  filtered correctly, and a row the upgrade leaves as stored is filtered by the
  same shape the upgrade reads.
- **"Own" is the outflow's wallet and every source over its descriptor.** Two
  sources over one descriptor are one wallet's keys (ADR-0036), both hold the
  change row under their own wallet id, and both run a receipt pass, so a
  wallet-id key cannot carry the rule: it would leave the rule true for one
  source and false for its sibling. `ProduceWalletOutputDecisionsOptions`
  therefore carries the descriptor group as a **required** field, so the exported
  function and the production path decide the same question and there is no mode
  in which candidacy is wallet-keyed. A pass whose own wallet has no record in
  `walletSources` has a group of itself, the only wallet it can know without a
  descriptor.
- **The receiving source still pairs.** The filter rejects an output row of the
  pass's wallet group whose transaction is the transaction of a `wallet-spend`
  outflow of that group. On the spending wallet's pass the change row is
  rejected; a sibling source's pass rejects it too; on the receiving source's
  pass the destination row belongs to a different descriptor, so it is not
  rejected and the outflow pairs with it.

The section's principle — a spend's change writes no receipt — stands, and is now
true without a band-shaped exception. ADR-0027's candidate rule, its 24-hour
window and its 10 000-sat tolerance are unchanged: the rule narrows candidacy by
shape, never by parameter.

### The derivation is one function, and it holds the arithmetic

`packages/core/src/chain-state/wallet-spend.ts` holds one pure function,
`deriveWalletSpendFigure`, and one predicate, `isWalletSpendOutflow`, both
exported through `chain-state/index.ts` and the `@zk-sats/core` barrel
(CONTRIBUTING §5.1, §4.8, ADR-0004). The derivation reads stored rows only — no
port, no chain read, no async, no Dexie — and its rule order is total:

1. no spent row carries `spentFeeSats` → no figure. The producer invents no
   outflow and the upgrade leaves the row exactly as stored.
2. the identity holds → `self-transfer`, `sats = sum(spent rows)`.
3. the subtraction is negative → `floor`, `sats = sum(spent rows)`.
4. otherwise `net`, `sats = the subtraction`; `0` outside the identity is `0`.

The fee is read from the spent rows, once per transaction, the way the producer
already reads it. The figure and the shape are one return value, so no caller can
take one without the other or recompute one of them. The producer and the upgrade
consume it, and neither holds arithmetic over `sats`, own outputs or the fee.
ADR-0027's candidate rule is where the one arithmetic on those figures stays: it
accepts a candidate only when the recorded `sats`, less the fee, is within its
tolerance of an output's value. This change removes no such comparison and
retunes none — it narrows candidacy by the shape this function returns, and the
tolerance and the window remain ADR-0027's.

### The version-6 upgrade and a stored pairing

A stored `wallet-spend` outflow written before this change carries the coin's
value. ADR-0019 makes a transform of existing rows its own decision, so the change
takes that path: schema version 6 repeats version 5's stores unchanged and adds an
`upgrade()` callback that rewrites `sats`.

**The predicate is the stored `pairingStatus`: every row that does not read
`paired` is rewritten.** A `pending` row and an `unpaired` row both are; only a
row whose stored `pairingStatus` is `paired` keeps its stored `sats`, whether the
pass wrote the pairing, a person asserted it, or a transfer group names it as a
member.

Why: a rewrite can only break a reading that a pairing provides, and an
`unpaired` row provides none — its assertion is already withdrawn. A 1:1 pair is
read by its status and the two ids alone, so it has nothing a figure change can
disturb, while ADR-0037 re-validates a group on every read: lowering a member's
`sats` can tip a balanced group into `excess`, the group then stops applying, and
its members fall back to ADR-0033's broken pair — read as `pending`, listed in
`brokenPairEventIds`, and unpairable, because Activity no longer offers it.
Leaving an `unpaired` row at its coin value is the opposite failure: ADR-0033's
table consumes `sats` on an `unpaired` outflow and ADR-0007 makes `unpaired`
final, so the spent coin's whole value would be drawn from the spending wallet's
lots for sats that never left it, and nothing could repair it afterwards.

The callback writes `sats` and nothing else: `id`, `type`, `occurredAt`,
`updatedAt`, `settlementCurrency`, `feeSats`, `description`, `note`, `sourceId`,
`sourceLabel`, `counterparty`, `externalId`, `txid`, `pairingStatus` and
`pairedEventId` are unchanged, so `updatedAt` — ADR-0014's local-owned merge key —
is not stamped by a migration. It writes no pairing and re-decides no receipt: the
pair the corrected figure balances lands on the receiving wallet's next pass. It
performs no chain read.

It recognises its own rows by recomputing the id — `isRemovedWriterEvent`'s shape:
`type === "selfTransferOut"`, a `txid`, a `sourceId`, an `externalId` of the
wallet id and the txid joined by a colon, and `id ===
makeLedgerEventId("wallet-spend", externalId)` — never by a namespace prefix, and
never by a text match on an id. An imported `selfTransferOut` carrying a `txid`,
another wallet's outflow, and an event this writer did not write are untouched.

### What ADR-0033 and ADR-0036 read after this

ADR-0033's "`sats` is gross on every outflow" is the **fee-inclusive** sense and
still holds: an outflow's `sats` includes the fee it consumes, whichever shape
produced it. What changes is ADR-0036 §"A spend's change writes no receipt"'s
consequence sentence: `pendingOutflowSats` reports the outflow's recorded `sats`
(ADR-0033 §"The pending reading"), and for a spend with change that recorded
figure is now the sats that left the wallet — the destination and the fee — not
the coin and the change. It stays ADR-0033's exposure figure and is never netted,
and a pure self-spend still reports the coin.

ADR-0036 §Consequences restates that consequence — "A spend that returns change
reports the change portion in `pendingOutflowSats` until the outflow pairs; the
figure is gross and never netted (ADR-0033)" — and it reads through the sentence
above: the outflow's recorded figure is what it reports, and after this change
that figure is the destination and the fee, so the change portion is not in it at
all. It is the same claim restated, not a third clause superseded, so a reader who
reaches ADR-0036's Consequences is pointed here rather than left with a figure
this change falsifies.

## Consequences

- A spend with change pairs its destination receipt without a transfer group and
  without a person, and the change is neither a lot nor a second movement: the
  spending wallet keeps the change's sats with the lot's proportional basis while
  the outflow consumes the fee.
- Activity renders `event.sats` (`docs/design/field-lists/activity.md`), so the
  corrected figure needs no field-list change and no new copy.
- The version-6 row is a transform, not a store: the seven stores version 5
  declared are repeated unchanged and no store, index or field is added
  (`docs/design/schema-versions.md`).
- A pre-version-6 backup restores its stored figures into a database whose
  upgrade has already run, because the payload carries no schema version and
  `replaceStores` writes the file's rows as stored. That residue is #267.
- A row that reads as `paired` keeps its coin-value `sats`, because the rewrite's
  predicate is the stored status. That residue is #265.
- The producer's identity, election, fee-on-the-row, unconfirmed-spend and
  "no write at an existing id" rules are untouched, so a scan cannot undo the
  upgrade and the upgrade is the only rewrite (ADR-0019, ADR-0036).

## Non-goals

- A row that reads as `paired` keeps its coin-value figure — #265.
- A derivation below zero keeps the gross figure and is not reported — #266.
- A backup minted before version 6 restores its stored figures — #267.
- An own output of the spending transaction the wallet's rows never saw is not
  subtracted, which is the late-history gap — #245.
- A spend paying more than one counterparty, and any partial placement of one
  movement — #248.
- A cross-party co-spend whose foreign values cancel reads as a self-transfer,
  which is this record's stated bound (above) rather than a delivery.
