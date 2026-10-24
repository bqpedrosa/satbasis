# ADR-0036: A wallet's spend is one ledger outflow

- Status: Accepted
- Date: 2026-10-24
- Issues: #243. Adds to: ADR-0025, ADR-0026, ADR-0027, ADR-0032. Narrows
  four ADR-0027 clauses by name (below); ADR-0027 is not edited. Defers two
  consequences to #244 and #245.

## Context

A watched wallet contributed receipts only. `chainStateUtxo` held an output's
value, height and time and nothing about what became of it, because the one read
it was built on — Esplora's `/address/{addr}/utxo` — returns unspent outputs and
nothing else: a spent output does not come back as spent, it stops appearing.
ADR-0027's producer was then defined over that data, and its own sentence is
literal: "`outflow` is non-null exactly when the receipt is a `selfTransferIn`".
A movement out of a wallet was therefore invisible, pairing had no second event,
and an unpaired destination receipt opened a null-basis lot while the sats the
same coins had left behind stayed held (ADR-0033).

Three decisions were not settled by the issue and were answered by a person
before this change was planned: what a spend that returns change does, what the
event's identity is, and what the new resource's refusal code is. A fourth was
raised while planning: what two sources over one descriptor do. This record is
what the change owes for all of them, and its probe evidence is the live
upstream's answers, not documentation.

## Decision

### The relay reads an outpoint's spend and a transaction's fee

`ChainPort` gains exactly two members, `fetchOutspend(txid, vout)` and
`fetchTransaction(txid)`, and `CHAIN_RELAY_FAILURE_CODES` gains exactly one
member, `CHAIN_TRANSACTION_NOT_FOUND` (502), with its
`Sources.wallet.failure.CHAIN_TRANSACTION_NOT_FOUND` message in the same diff.
The allowlist is host-scoped, so no operator configuration changes (ADR-0025).

The shapes were probed against the live default upstream (mempool.space) on
2026-10-24:

- `GET /api/tx/{txid}/outspend/{vout}` answers `200 {"spent":false}` for an
  unspent output; `200 {"spent":true,"txid":<spending txid>,"vin":<input
  index>,"status":{"confirmed":true,"block_height":…,"block_hash":…,
  "block_time":<unix seconds>}}` for a spent one; and for an unconfirmed spend
  `{"spent":true,…,"status":{"confirmed":false}}` with the block fields
  **absent**, never nulled.
- `GET /api/tx/{txid}` answers `200` with `txid, version, locktime, vin[],
  vout[], size, weight, sigops, fee, status`. `fee` is the transaction's fee in
  sats and is the only fee source; nothing is computed from inputs. A mempool
  transaction carries `"status":{"confirmed":false}` with the block fields
  absent.

Refusal mapping, recorded from the same probe:

- An unknown txid on `/tx/{txid}` is `404` with a `text/plain` body
  `Transaction not found`. It is `CHAIN_TRANSACTION_NOT_FOUND`, and nothing else
  maps to it.
- An unknown txid or an out-of-range vout on `/outspend` is
  `200 {"spent":false}` — never a refusal. `spent:false` is therefore only ever
  read for an outpoint that arrived from a `/utxo` answer, and the port never
  reads it as a claim about an outpoint it did not receive.
- A body without a `spent` boolean, a `status` that claims confirmation and omits
  a block field, or a transaction without a fee is `CHAIN_UPSTREAM_INVALID_PAYLOAD`
  (ADR-0025's rule, and what keeps an invalid answer from reading as an unspent
  output). The relay emits an unconfirmed status as explicit `null` block fields,
  as it already does for an output.
- A `429` stays ADR-0030's rate limit; a timeout keeps
  `CHAIN_UPSTREAM_TIMEOUT` and a `5xx` `CHAIN_UPSTREAM_ERROR`. No cap mapping is
  widened: `CHAIN_UTXO_LIMIT_EXCEEDED` and `CHAIN_HISTORY_LIMIT_EXCEEDED` stay
  endpoint-scoped to `/utxo` and `/txs`, and any other 4xx from either new read
  is `CHAIN_UPSTREAM_ERROR`, because a transaction read has no cap semantics to
  report.

The client calls the relay at `GET /api/v1/chain/outspend?txid=&vout` and
`GET /api/v1/chain/transaction?txid`; those two routes are the surface this
change adds, and each names exactly its own parameters. Both sit inside the
existing origin, per-client rate-limit and allowlist guard chain, before
validation and any outbound call, and the middleware's completion line carries
no path, no query string and no txid because it is inherited rather than
reimplemented. Each query schema is a strict object over its own parameters, so
an address, descriptor, xpub, address set or upstream/host/base-URL parameter is
a `400`. The relay makes one outbound call
per query and retries nothing; the client paces the spend reads as it paces the
walk (ADR-0029).

### One spending transaction is one movement

A confirmed spend of the wallet's stored outputs writes one `selfTransferOut`:
`pending`, `pairedEventId: null`, `sats` the sum of that wallet's stored outputs
the transaction spent, `feeSats` the transaction's fee, `occurredAt` the spending
block's time, `txid` the spending transaction, `sourceId`/`sourceLabel` the
wallet's. One transaction writing two spent outputs writes one event whose
`sats` is the sum, not two events and not two fees.

`settlementCurrency` takes ADR-0027 Q2's answer for receipts: the currency the
pass creates under, chosen once at creation and preserved by every later pass. A
no-basis inbound lot is denominated in the currency of the pass that received it,
and a spend is the same act in the other direction.

An unconfirmed spend is recorded on the row and writes no event: `occurredAt`
cannot be invented from the wall clock, and the block fields stay `null`
(ADR-0026's rule that a height and a time are real or `null`).

### The fee is an observation on the row, and the scan is the only chain reader

A spend's fee is not a query the pass makes. The scan reads
`/tx/{spending txid}` once per distinct spending transaction whose rows carry no
fee, and stores the upstream's `fee` as `spentFeeSats` on **every** stored row
that transaction spent, merged like the other three fields. The producer then
reads one fee per spending transaction from its own rows, however many rows carry
it, and a transaction whose rows carry no `spentFeeSats` writes no outflow,
because nothing is invented.

This is what keeps `produceWalletPassDecisions` and the statement import
portless: neither constructs a chain-query port, and ADR-0032's "No chain query
and no chain observation" holds without narrowing — the outflow an import writes
comes from stored rows alone. Only a scan can learn a fee, so
`CHAIN_TRANSACTION_NOT_FOUND` reaches a person through a scan, never an import.

### A spend's change writes no receipt

A confirmed output whose `txid` is a transaction in which *this* wallet spent its
own stored outputs — decided from the same rows, by a stored output of the wallet
carrying that `spentByTxid` — is a receipt candidate only when ADR-0027's
candidate rule accepts it. When it has no candidate, or an ambiguous set, it
writes nothing: not an `unknownBasisAcquisition`, not a pending receipt. An
output whose creating transaction is not a wallet spend keeps ADR-0027's mapping
exactly, `unknownBasisAcquisition` at zero candidates included. A pure
self-spend — a spend that pays another address of the same wallet — still writes
the destination receipt, and the same pass pairs it with the outflow.

Why: the outflow already stands for the whole movement and the change never left
the wallet, so a receipt for it opens a null-basis lot with the change's own sats
while the outflow's sats stay held — the double count #243 exists to remove, for
the one shape its fixtures miss. Separating the change from the payment needs a
partial pairing, which is #244's many-to-many group and not this change.

Consequence to state: `pendingOutflowSats` reports the outflow's recorded gross
`sats` (ADR-0033), so a spend with change reports the change portion as exposure
until the outflow pairs. It stays ADR-0033's exposure figure and is never netted.

### The identity is wallet-scoped

`LEDGER_EVENT_ID_NAMESPACE` gains `walletSpend: "wallet-spend"`, fixed forever;
the event's `externalId` is `${walletId}:${txid}` and its id is
`makeLedgerEventId("wallet-spend", externalId)`. `sats` is the wallet's own sum,
so the identity is the wallet's too: a txid-only id would compute one id for two
different sums, and ADR-0023's first-writer rule would record one wallet's sum
under the other wallet's `sourceId` permanently. One transaction spending two
watched wallets' outputs is two movements, one event each, each truthful to its
wallet and each carrying its own wallet's source set once.

A pass writes nothing when an event already exists at that id — no rewrite of
`sats`, `feeSats`, `occurredAt`, `settlementCurrency` or source — so a re-scan
reproduces the event and a re-scan after an unpair re-pairs nothing (ADR-0014,
ADR-0027 Q3). The only write an existing outflow accepts is ADR-0027's pairing
write, which changes `pairingStatus`/`pairedEventId` and nothing else. ADR-0014's
merge is for an imported event; this writer is not an import.

A cross-wallet co-spend therefore writes one outflow per wallet, each carrying
that transaction's fee, so the fee is counted twice across the two. Conserving one
transaction across many events and its fee arithmetic is #244's; so is a wallet
whose outputs are co-spent with a wallet the user never imported.

### The row records what became of the output, monotonically

`ChainStateUtxo` gains four nullable fields: `spentByTxid`, `spentBlockHeight`,
`spentBlockTime` (epoch milliseconds, converted where the upstream's seconds
enter, as ADR-0026 already does for `blockTime`; `0` is never a sentinel) and
`spentFeeSats` (the spending transaction's fee in sats, as the upstream reports
it, never computed). An unconfirmed spend is `spentByTxid` set with both block
fields `null` and writes no event; a later scan fills them and writes the one
event. Absent is unobserved, never unspent.

`observeUtxo` merges each field as `incoming ?? stored`, exactly like
`linkedEventId`, so a write carrying `null` never erases a recorded spend or fee,
and no writer clears one. The reason is the one ADR-0026 gives for the link and
ADR-0027 gives for a written event: a spend event has no delete path, so a row
that forgot its spend would disagree with a log that still holds the event, and
nothing could withdraw it. A reorg that unspends an output must therefore decide
what happens to the event first; it is not a row clear, and this change takes no
position on it.

No schema version is declared and there is no data migration.
`docs/design/schema-versions.md`'s test is "a change that has to change what a
declared version holds": the four fields are additive and nullable, no store or
index changes, nothing rewrites an old row, and an old row's absence of them *is*
the unobserved state the model already requires. The register stays at four
versions and the old-shape row is proven by a unit test that opens one and pins
that it reads as unobserved, writes no event, and is filled in by a later
observation. If a later change must rewrite stored rows, that change is the
migration.

### One descriptor is one movement, and one elected source writes it

Two sources over one descriptor are one wallet's keys, so one on-chain movement is
one outflow. ADR-0026's and ADR-0027's dedupe sentence is therefore not narrowed;
the election deduplicates, and the identity stays wallet-scoped.

- The spend pass stays per wallet source. A source writes a `wallet-spend`
  outflow only when it is the first source of its descriptor group in a total
  order — ascending `createdAt`, then `id` compared in code-unit order (ADR-0027's
  tie-break; never `localeCompare`) — so the writer is the same on every scan and
  does not depend on the order the sources store returns. A source nobody shares
  a descriptor with is its own group and always writes.
- The group is the stored `kind: "wallet"` sources whose descriptor equals this
  one, read once per batch through `listWalletDescriptors` and passed to each pass
  as a producer parameter, not a store or a second read. Both the post-scan pass
  and the statement-import batch supply it, so no call path decides the election
  alone.
- The elected pass's `sats` is the movement's: two sources over one descriptor
  derive the same addresses and hold the same outpoint rows, so its sum over its
  own stored spent rows is the group's. A group member whose rows are older or
  narrower is the late-history gap #245 owns, not a second spend.
- A non-elected source writes no outflow at its own id. It still records the
  spent fields on its rows — the observation is shared, the event is not — and its
  receipt pass writes what ADR-0027 gives it: the same outpoint id from both
  sources, the first writer deciding `sourceId`/`sourceLabel`, and the elected
  outflow pairing with the receipt.
- The removed-writer case: if the elected source is removed after it wrote, the
  remaining source becomes its group's first and must not write a second outflow
  at its own id. The pass writes nothing when the log already holds a
  `wallet-spend` outflow carrying this spending `txid` whose writer is not among
  the current wallet sources — a removed source's events stand (ADR-0023) and its
  movement is not re-written under a new id. A co-spend with a live source is
  untouched, because that writer is in the current list.

A movement that spans two descriptors — a real co-spend needing to be conserved as
one — is #244's.

### What ADR-0027 loses, named

Four ADR-0027 clauses are narrowed, not superseded, and ADR-0027 is not edited:

- "`outflow` is non-null exactly when the receipt is a `selfTransferIn`" no longer
  describes the pass's return: it also emits an outflow with no receipt (a spend
  that pays none of the wallet's addresses). The invariant survives inside a
  decision — `WalletOutputDecision.receipt` stays non-nullable and its `outflow`
  is non-null exactly when that receipt is a `selfTransferIn` — while ADR-0027's
  inflow-only `WalletOutputDecision[]` is replaced by `WalletPassDecisions`,
  whose second branch, `outflows`, carries a `selfTransferOut` with no receipt,
  written `pending`, so the compiler accepts both shapes.
- The displaced output of a transaction that is a wallet spend is not a receipt:
  its mapping becomes conditional on the candidate rule, so a change output is
  displaced rather than recorded as an `unknownBasisAcquisition`.
- The three-way output mapping is therefore conditional on whether the creating
  transaction is a wallet spend. The other two branches — a candidate pairs, an
  ambiguous set writes nothing — are unchanged.
- **Candidate selection** no longer treats `txid` equality as irrelevant: an
  outflow whose `txid` is the transaction that spent the output
  (`output.spentByTxid === event.txid`) is not a candidate for that output, while
  an outflow with a `null` `txid` is unaffected. ADR-0027 states that `txid`
  equality "neither adds nor removes a candidate"; a wallet-spend outflow's
  `sats` is the spent output's own gross value, so under the two parameters alone
  that output would claim the outflow, pair its receipt with the very spend that
  consumed it — a circular pairing — and, because ADR-0027's claim order walks
  outputs by block time, leave the destination receipt of a pure self-spend with
  nothing to pair. The exclusion is what keeps a pure self-spend's destination
  receipt paired; every output the candidate did not consume keeps §Candidate
  selection exactly.

Q1's re-decision still repairs the producer's own untouched receipt; Q2's
currency answer is reused above; Q3's "no completed search writes no `unpaired`"
still holds. The claim-order tie-break is reused by the election.

### What a pending wallet outflow does when a statement import brings the other end

Nothing automatic. An import runs each wallet's receipt pass and no counterparty
search (ADR-0032), so a wallet outflow whose other end a later statement brings
stays `pending` and a person pairs it. ADR-0007 and ADR-0027 Q3 govern; anything
wider — an automatic search over imported events — is #200's.

## Consequences

- A spend of a watched wallet is now a ledger event, so the chain #243 names (15
  withdrawals in, 2 consolidating sends out) is 17 automatic one-to-one pairs with
  no change to the lot engine.
- A spend that returns change reports the change portion in `pendingOutflowSats`
  until the outflow pairs; the figure is gross and never netted (ADR-0033).
- An output that already holds a receipt from a scan before this change keeps it —
  there is no delete path — so a pre-existing change receipt is not withdrawn;
  from now on such an output writes no receipt.
- A scan makes one `outspend` read per stored output not yet seen spent and one
  `transaction` read per distinct spending transaction whose rows carry no fee,
  paced across relay windows, so a wallet with many outputs lengthens a scan by
  that many calls and may pause for a window (ADR-0029). Those two reads are the
  only chain reads this change adds.
- A cross-wallet pair lands on the receiving wallet's pass, so two syncs in the
  natural order — spender, then receiver — produce it, and the receiver's next
  pass repairs any receipt written before the spender's outflow existed.
- Two sources over one descriptor write one movement; the non-elected source
  shares the observation, not the event; a removed elected source's event stands
  and is not re-written at the remaining source's id.
- The wallet row's found totals keep `field-lists/sources.md`'s literal rule: a
  stored spent output still counts in its "outputs" and sats, because the rule's
  subject is the stored rows and the row remains what the scan observed.
- `docs/design/glossary.md` moves **Self-transfer**, **Source** and **Utxo** to
  agree with the code; `docs/design/field-lists/sources.md` states what the wallet
  row now knows and lists the new failure code.

## Non-goals

- **The issue's consequence 2 is not delivered.** A wallet first imported after
  its outputs were spent still shows a balance and no past. Delivering it needs
  `/address/{addr}/txs`, a paged read ADR-0025 bounds and never persists, plus the
  walk's pacing and ceiling (ADR-0029, ADR-0031, #216). It is **#245**, with the
  acceptance criteria and the readiness marker.
- **Pairing a spend with its own change** (a partial outflow) is **#244**'s
  many-to-many group.
- **Conserving one transaction across many events** — a cross-wallet co-spend's
  fee counted once, and a movement spanning two descriptors — is **#244**'s.
- **Importing the Coinbase Wallet app** as a source is **#244**'s case.
- **A reorg that unspends an output** is out of scope: recorded spends are
  monotone and a written spend event has no delete path, so withdrawing one is a
  decision this record does not take.
- Re-deriving a wallet's balance from spends, or reconciling it against a
  chain-reported balance (#163), a spend's fiat value and realised P&L (#224), and
  FX conversion of a spend (#223) are unchanged non-goals.
- No mempool watcher, polling or websocket; no second upstream, indexer or SPV; no
  schema version or migration for the four fields.
