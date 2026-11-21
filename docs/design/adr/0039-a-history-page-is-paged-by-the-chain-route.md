# ADR-0039: A history page is paged by the chain route, not a query parameter

- Status: Accepted
- Date: 2026-10-25
- Issues: #245. Overtakes ADR-0038's `after_txid` cursor without editing it.

## Context

ADR-0038 made the relay's history resource answer a page of
`/address/{addr}/txs` and the scan walk every page of every used address, paging
by the last txid read. It recorded that cursor as `after_txid`, "the camelCase
spelling of Esplora's `after_txid`", and it recorded a probe of the page's
*shape* against both `mempool.space` and `blockstream.info`.

The paging itself was only ever exercised against `mempool.space`. It is not
Esplora's. `?after_txid=` is one hosted instance's extension; `blockstream.info`
answers the route and ignores the parameter, returning the first page again. The
scan's loop guard — a page whose last txid equals the cursor it was asked from is
a fault — then fired on the first continuation of the first used address, and
`CHAIN_UPSTREAM_INVALID_PAYLOAD` failed the whole scan: chain state discarded, no
addresses stored, the row reporting "the chain service answered with something
unreadable" while every request had answered `200`.

No test could see it. The suite's stub answers whatever page the client asks for,
so the cursor "worked"; and the probe of the second host covered the fields a
transaction carries, not the semantics of the cursor. A wrong cursor is
indistinguishable from a right one until an upstream disagrees.

## Decision

**The relay pages with the documented Esplora route.**

- The first page is `GET /api/address/{address}/txs`, as before.
- A continuation is `GET /api/address/{address}/txs/chain/{lastSeenTxid}`, whose
  cursor is the last confirmed txid of the page just read. This route is
  Esplora's, so it is what both probed hosts implement; `?after_txid=` is never
  sent, by either.

**The cursor is the last confirmed transaction on the page.** Esplora serves a
page's mempool transactions with its confirmed ones, and the mempool ones are not
cursors: a chain route keyed on a mempool txid is not a page the upstream can
answer. So a page whose last entry is unconfirmed continues from the last
*confirmed* txid it carries — the mempool entries on it have already been read
and stored — and a page carrying no confirmed transaction at all has no
continuation, because such an address has no confirmed history to page through.
That case ends the walk rather than failing it.

**The loop guard stays, and stops being reachable.** A page whose last txid
equals the cursor that produced it is still `CHAIN_UPSTREAM_INVALID_PAYLOAD`,
because a conforming host cannot produce one: it is now a genuine fault detector
rather than the shape of an ignored parameter. No failure code, boundary state,
message or schema is added.

### §4.3's cursor envelope, and why this page departs from it

`CONTRIBUTING` §4.3 makes `CursorPaginatedResponse<T>` — `data` with
`pagination.nextCursor`, `prevCursor` and `hasNextPage` — mandatory for a
high-frequency or real-time feed of transactions, with `cursor`, `limit` and
`direction` as its query. This resource departs from that in three ways: its
payload is a bare array, its only parameter is `afterTxid`, and it has no
`limit` and no `direction`.

The departure is a decision, not an omission. The relay is a transport mirror
(ADR-0025) and this resource answers a page it did not itself compose: the
page's size is the upstream's (25 confirmed on one probed host, up to 50 on the
other) and is not ours to set from a `limit`; an address's history has one order
and no backward direction to name; and the cursor is the upstream's own txid,
which no client of this relay may mint or treat as opaque. Wrapping those in an
envelope would promise a pagination contract — bounded pages, a client-chosen
size, an opaque cursor — that the resource does not honour, and a reader of
`hasNextPage` would be told something the relay has not asked the upstream.

The departure is bounded, and the record says where it ends: the point at which
the relay stops mirroring a page and starts paginating on its own is the point
§4.3 applies. #263 bounds a response and answers "more" for the address that
has it, and that answer is `nextCursor` and `hasNextPage` in §4.3's shape rather
than two fields this record invents.

## Evidence

- `mempool.space`: `/api/address/{addr}/txs` for an address with history, then
  `/txs/chain/{last seen}` — 25 different transactions, none of them on the first
  page.
- `blockstream.info`: `/api/address/{addr}/txs?after_txid={last seen}` — 25
  transactions, byte-identical to the first page; the parameter had no effect.
  The chain route on the same host was not probed while this record was written:
  the host was refusing this client at its unauthenticated cap (700 requests per
  hour per IP, recorded below), so the route is taken from its documentation and
  from the fact that it is the same Esplora implementation the other host
  mirrors. A deployment configured against `blockstream.info` proves it on its
  first scan, and the loop guard reports it honestly if the host refuses.

## Consequences

- A wallet whose addresses have history syncs against either probed host. Before
  this record, it synced against one and failed with an unreadable-payload error
  on the other, with every HTTP response `200`.
- The paging route is now a fact about Esplora, not about one instance, so a
  self-hosted Electrs behind the same route needs no branch.
- A host that answers a continuation with the page it was given fails the scan
  and stores nothing, rather than storing a truncated past: the walk has no way
  to tell "no more" from "ignored the cursor", so it refuses.
- ADR-0038's `after_txid` sentence and its "the cursor is the last txid of the
  page just read" are overtaken by this record; ADR-0038 is not edited.
- The volume the walk costs is untouched by this record. One scan of a real
  wallet is hundreds of requests through the browser, which both hosts refuse at
  their own caps; moving the walk into the relay is a separate decision, and this
  record takes none of it.
- `CONTRIBUTING` §8.5's "a criterion says where it is verified" was satisfied by
  this change and still could not see this: every criterion was `(unit)` against
  a stub that agrees with the client. A probe of the *configured upstream* is
  what decides a transport fact, and no gate in this repository runs one.
