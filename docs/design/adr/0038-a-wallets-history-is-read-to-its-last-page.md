# ADR-0038: A wallet's history is read to its last page

- Status: Accepted
- Date: 2026-10-25
- Issues: #245. Adds to: ADR-0025, ADR-0026, ADR-0029, ADR-0031, ADR-0035,
  ADR-0036. Overtakes ADR-0025's description of `fetchTransactionCount` without
  editing it. Refuses, rather than defers, a per-address page ceiling and the
  boundary state it would need.

## Context

#243 made a watched wallet's spend a ledger outflow, but only for an output the
scan had already stored: `/address/{addr}/utxo` answers unspent outputs and
nothing else, so an output spent before the first scan stops appearing and its
past is lost. A wallet imported today over a descriptor whose activity already
happened therefore showed a balance and no history, and a statement's withdrawal
had no on-chain receipt to pair with. ADR-0036 recorded that gap as not
delivered and named #245 as where it would be.

The read that closes it already existed at the relay and had only ever been used
to answer "does this address have any transactions": one page of
`/address/{addr}/txs`, bounded by the upstream and mapped to
`CHAIN_HISTORY_LIMIT_EXCEEDED`. This record is the change that turns that page
into the wallet's past — every page of every used address, every output across
them stored, and the rows handed to the passes that already exist.

One decision was not settled by the design and was answered by a person before
this change was planned: what bounds an address's page walk, and what a walk
that stopped there reports. The answer is **no page ceiling**, and the change
does not invent one.

## Decision

### The relay's history resource answers a page

`GET /api/v1/chain/history?address=&afterTxid=` returns one page of the
address's transactions as its payload — an array, as `/utxos` returns its array
— inside the standard envelope. `afterTxid` is optional and is the last txid of
the page just read; it is the camelCase spelling of Esplora's `after_txid` and
the only paging parameter accepted. The query schema is a strict object over
`chainAddressSchema` plus that cursor, so an upstream, host or base-URL
parameter, a descriptor, an xpub, an address set or any other parameter is a
`400` before any outbound call. The three guards (origin, rate limit, allowlist)
stay in front of validation, and the completion line still carries no path, no
query string and no address.

The page shape was probed against the live default upstream (mempool.space) and
a second hosted Esplora (blockstream.info) on 2026-10-25. The answers themselves
are not kept with this repository, so this record cites no path to them: the
table below carries the shapes a reader needs, and a change that needs a raw
answer re-probes the two hosts rather than relying on this one. Each transaction
is mirrored as:

| Field | Mirrored as |
| --- | --- |
| `txid` | `txid` |
| `status` | `status` — `block_height`, `block_hash`, `block_time`, with all three explicit `null`s for an unconfirmed transaction and `CHAIN_UPSTREAM_INVALID_PAYLOAD` for a confirmed one that omits any of them |
| `vin[]` | `vin[]` — each entry the outpoint it spends, `{txid, vout}` |
| `vout[]` | `vout[]` — `n`, `value` and `scriptpubkey_address` (`null` when the output pays none) |

`prevout`, `scriptsig`, `scriptsig_asm`, `witness`, `sequence`, `fee` and every
other page field are not mirrored: the relay mirrors what its consumers need and
nothing else, and a later consumer of a field this record does not name is a new
decision (ADR-0025's mirror rule). The upstream carries no output index, so the
relay originates `vout[].n` from the array position, which is the output's index
by definition.

The one shape that is not a mirror is the coinbase input, because a mining
payout address's history always contains one and the probed shape is not an
outpoint at all. Both probed hosts answer `is_coinbase: true`, `prevout: null`,
an all-zero `txid` and `vout` `4294967295`; an Esplora that omits the pair is the
same input. An input the upstream reports `is_coinbase` is therefore emitted as
`{txid: null, vout: null}` whatever the upstream put there — absent, explicitly
`null`, or the zero outpoint — and never refuses the page. The flag decides, not
the fields' absence, because reading the probed zero outpoint as real would
record a spend of `000…0:4294967295` by every coinbase transaction. An input
that is not marked coinbase and carries no usable outpoint is
`CHAIN_UPSTREAM_INVALID_PAYLOAD`.

Refusals keep ADR-0025's endpoint-scoped mapping, and no code is added:

| Upstream answer | Code |
| --- | --- |
| A refused history call (including `400 after_txid not found`) | `CHAIN_HISTORY_LIMIT_EXCEEDED` |
| `429` | `CHAIN_RATE_LIMITED` with the relay's `retryAfterMs` (ADR-0030) |
| `5xx` | `CHAIN_UPSTREAM_ERROR` |
| No answer within the timeout | `CHAIN_UPSTREAM_TIMEOUT` |
| A `200` body of the wrong shape | `CHAIN_UPSTREAM_INVALID_PAYLOAD` |

No refusal is an empty page and no empty page is a refusal: only a genuine `[]`
ends a walk. The resource answers one outbound call per query and retries
nothing (ADR-0025), and `fetchTransactionCount` — which answered a count of the
page — is replaced by the page read at the same route. ADR-0025 is not edited;
this record is what overtakes its sentence.

The probed page held 50 transactions on a confirmed-history page; ADR-0025
records the upstream's bound as 50 mempool plus 25 confirmed. No client-side
bound depends on either number, because only the empty page ends a walk.

### There is no page ceiling, and why

A used address's history is read from its first page to the page the upstream
answers empty, keyed by the last txid of the page just read. Every page read is
one relay call, paced across relay windows per ADR-0029; every output any page
names — spent and unspent alike — is persisted as a `utxos` row, merged per
ADR-0026. The walk is per walked address, for every address the address walk
marked used, on every scan.

Acceptance criterion 5 of the issue says the walk stops at "the walk's ceiling"
with a boundary state that says so. That ceiling does not exist and this change
does not invent one. AC 5 is restated as: **an address whose history spans more
than one page has every page of it read and every output across them stored, and
a scan of such an address reports the same boundary state the address walk alone
would report** — one of the three existing `ChainBoundaryStates`, underived from
the history read.

A fourth boundary state is refused on ADR-0031's rule rather than for taste. A
state reporting a truncated history would offer the deeper scan for a result
that scan cannot produce, because the deeper scan raises *addresses* and not
*pages*: a control the user presses and nothing changes. It would also claim,
per the glossary's two limit outcomes, that funds may sit beyond the derived
address range, which is false when the gap was proven and only a page was cut.
`CHAIN_BOUNDARY_STATES` therefore keeps its three members, and
`boundaryStateOf`, `completedChainWalk`, `chainScanSchema`, `gapProven`, the
glossary's **Gap limit** entry, the field lists and the wallet messages are
untouched.

### The cost's real bounds

The issue's "A bounded cost" bullet is restated as **the cost's real bounds**,
and none of the three is a number this client invents:

- the **address limit** that decides how many addresses are read (20, or 100 on
  a deeper scan, ADR-0029);
- the **paced relay budget**, which bounds duration rather than attempt count,
  so a heavy address's walk may span several relay windows (ADR-0029);
- the **upstream's page size**, which is the upstream's bound and not ours
  (ADR-0025).

Reading to the end costs one extra relay call per address that has any history —
the empty page that proves the walk ended — and that call is accepted as the
price of never truncating silently. A long walk reports itself through the scan
progress that already exists: the source is `syncing` with its per-chain counts,
and the outcome equals an unpaced walk's, so no status, field or copy is added.

The one guard is a loop guard, not a bound, and it invents no state. A page
whose last txid equals the cursor it was asked from proves the upstream is not
honouring the paging contract, so the walk stops there and the scan fails with
`CHAIN_UPSTREAM_INVALID_PAYLOAD` — an existing `SCAN_FAILURE_CODES` member whose
meaning is exactly "the answer was not the shape it agreed to" — taking the
existing failure path: error status, chain state discarded. No new failure code,
no new boundary state, and the relay's own shape validation is unchanged.

### The scan turns the pages into rows, and the passes read them

The scan folds the pages it reads into compact accumulators — outputs keyed by
outpoint, and spends keyed by the outpoint a `vin` names — rather than retaining
raw pages. An input with no outpoint records no spend, so a coinbase transaction
contributes nothing to the spend map while its own outputs are stored like any
other transaction's. Rows are built once against the walk's derived address
rows: an output paying one of this scan's addresses gets the composed row id, its
`addressId`, its funding height and time and, when a page's `vin` names it, its
`spentByTxid` and spend block fields. An output paying any other address writes
nothing, so no row ever names an address the scan did not store.

The `/utxo` read stays and is not replaced: the two discovery paths converge on
one row per outpoint, written in one batch, so a scan over both reads writes one
row and the receipt pass writes one event at
`hash("wallet", "txid:vout")` whichever read found the output. A spend's fee is
the spending transaction's `fee` from the relay's transaction resource, read
once per distinct spending transaction whose rows carry no fee and stored as
`spentFeeSats` on every row it spent (ADR-0036) — never computed from the page,
even though the page carries a `fee` field the relay does not mirror.

Re-observation merges exactly as before (ADR-0026, ADR-0036): a write carrying
`null` never erases a recorded link, spend or fee, and a second scan over the
same outpoint leaves one row. Block times enter the web client as epoch
milliseconds once, where the upstream's seconds are read; `0` is never a
sentinel and an unconfirmed value is `null`.

Nothing about the ledger passes changes. A confirmed output reaches ADR-0027's
receipt pass as any `/utxo`-discovered output does; a confirmed spending
transaction reaches ADR-0036's spend pass as one wallet-scoped outflow; a spend's
change writes no receipt and a pure self-spend's destination receipt still pairs.
What is new is only that the rows are fuller, and that `WalletScan.utxoCount` is
read off the stored rows after the write rather than off this scan's own
observations — so a narrower scan after a wider one cannot report fewer outputs
than the wallet row shows.

### The wallet row reports what the history found

One consequence is worth stating in this record because this change is what makes
it visible at scale: the wallet row's "found" totals count every stored `utxos`
row, so a wallet imported today reports the outputs it ever received, held or
spent, not only what it holds — an address whose history is fully spent is
counted with the rest. That is what `docs/design/field-lists/sources.md` already
says the row reports, and what the wallet is *worth* is Home's figure derived
from the ledger event log (ADR-0034), never this row.

### What does not move

No `ChainBoundaryState`, no scan failure code, no message, no Dexie version,
store or index, and no page-ceiling constant is added. The new rows use the
existing `chainStateUtxo` fields and the existing `utxos` store, so
`docs/design/schema-versions.md` is unchanged (ADR-0019, ADR-0026). No
descriptor, xpub or address set reaches the relay: only an individual derived
address and the cursor travel.

## Consequences

- A wallet imported after its outputs were spent now lists them, with a receipt
  for what it received and a pending outflow for what it spent, and a later
  statement withdrawal pairs with the receipt the history discovered instead of
  leaving an estimated basis.
- A scan of a wallet with long histories costs one relay call per page per used
  address plus the terminating empty page, paced across windows, and its duration
  is bounded by the relay's configuration rather than by an attempt count. A
  wallet with many used addresses and long histories may take several windows;
  the scan stays `syncing` throughout.
- A re-scan re-observes the same pages and merges into the same rows, so the
  second scan of an unchanged wallet writes the same observations and no new
  events.
- An upstream that does not honour `after_txid` makes the scan fail with
  `CHAIN_UPSTREAM_INVALID_PAYLOAD` rather than loop, and its chain state is
  discarded as any genuine failure's is (ADR-0029).
- `transactionCount` is gone from `ChainPort`; a caller that wanted a count reads
  the page and counts it.

## Non-goals

- **A per-address page ceiling and the boundary state it would need** are refused
  by this record, not deferred: nothing in this change waits on one, and no issue
  is owed for it.
- A fourth boundary state, new scan copy, or a new scan failure code is refused
  for the same reason ADR-0031 refuses a control that cannot change its answer.
- Re-deriving a wallet's balance from spends and reconciling it against a
  chain-reported balance (#163), a spend's fiat value and realised P&L (#223),
  and FX conversion (#224) stay non-goals.
- Many-to-many pairing is ADR-0037's, in the shape it delivers.
- Reading the spending transaction's fee off the page, a second upstream, an
  indexer or SPV, and any new progress surface are out of scope (ADR-0025,
  ADR-0029, ADR-0036).
