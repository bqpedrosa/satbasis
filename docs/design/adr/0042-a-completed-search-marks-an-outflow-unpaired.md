# ADR-0042: A completed search marks an outflow unpaired

- Status: Accepted
- Date: 2026-10-30
- Issues: #200, #222
- Reads: ADR-0004 (core is pure), ADR-0007 (`pending` is provisional,
  `paired` moves lots, `unpaired` is a disposal), ADR-0022 (an inbound row is a
  `pending` `selfTransferIn`), ADR-0023 (a `Source` is the account), ADR-0026
  (chain state is derived and disposable), ADR-0029 (the client paces the walk),
  ADR-0035 (a Coinbase export is a source kind with rows), ADR-0036 (a wallet's
  spend is one ledger outflow), ADR-0037 (one movement may be many events),
  ADR-0040 (a spend reports the sats that left it)
- Supersedes: ADR-0027 §Q3's sentence naming the evidence — "a completed scan per
  wallet source at or after `outflow.occurredAt + windowMs`, a walk that ended
  `complete` (a `limit reached` walk is not evidence either way), and at least one
  wallet source" — and nothing else in ADR-0027. Its decision that the producer
  itself writes no `unpaired` stands, as does its subject rule. ADR-0027 is not
  edited. Also ADR-0032's "An import is evidence of a candidate, never of a
  completeness claim", in both its halves. The second — "It writes no
  `pairingStatus: "unpaired"` … #200 owns that writer and its evidence rule" —
  is answered because the seam the pass keeps is the import's: an import can now
  write the verdict over a search it did not itself run. The first is answered
  too, and by the same rule: an import's own rows are completeness evidence for
  the source whose statement carried them, since a `strike`/`coinbase` source is
  accounted when its newest event is at or after the bound (below), and every
  such event is a row an import stored. What survives of that first half is
  narrower than "a statement is evidence of a candidate only": over the
  outflow's own source a statement is exactly that, because the outflow's own
  source is excluded from the accounting set. The rest of ADR-0032 stands — the
  batch stays per-wallet, and it still adds no chain query and no chain
  observation. ADR-0032 is not edited.

## Context

ADR-0007 gives a transfer three statuses and makes `unpaired` a completed search's
verdict. ADR-0027 delivered `pending → paired`, wrote in §Q3 that #200 owns the
other writer, and sketched the evidence it expected: a completed scan per wallet
source, a walk that ended `complete`, and at least one wallet source. #200 is that
writer.

The sketch was not implementable as written, for two reasons. A walk's outcome —
`ChainScan.status` and `boundaryState` — is session state: it is returned to the
screen that ran the walk and is not stored anywhere, because ADR-0026 makes chain
state derived, disposable and excluded from the backup, and `apps/web` keeps only
`addresses` and `utxos` rows per wallet. And a pure producer in `packages/core`
(ADR-0004) cannot receive a `WalletScan` it never sees. So completeness had to be
found somewhere, and reading it off the `sources` row would have made it
backup-carried state that a restore rewrites.

On 2026-10-30 the maintainer answered where completeness lives: derived from the
stored `addresses` rows ADR-0026 already keeps, with no new store, no Dexie
version, no backup member and no `field-lists/sources.md` change. A version-7
outcome store, a field on the `sources` row the backup carries, and session-only
evidence were refused, and this record does not reopen them.

## Decision

### The subject

An event whose `type` is `selfTransferOut`, `pairingStatus` is `pending` and
`pairedEventId` is `null`. Nothing else: a `paired` outflow, an `unpaired` one,
and every non-transfer type are never revisited. A group member is already out —
ADR-0037 makes it `paired` with a `null` id — so no group lookup is needed.

An `unpaired` row is final here. The pairing panel can still pair it (ADR-0037),
and that writes `paired`; this pass never rewrites a verdict it or a person wrote.

### The bound, and which sources are asked

`bound = outflow.occurredAt + windowMs`, `windowMs` being the caller's parameter,
unchanged from ADR-0027.

Every `Source` in the ledger is asked, not only the wallets and not only the one
just scanned. Two are skipped, for opposite reasons:

- the **outflow's own source** (`s.id === outflow.sourceId`) is not asked: the
  statement that carries a `Send` may end at the `Send`, and requiring it to
  export past its own row would refuse the verdict in exactly the case it exists
  for. An outflow with `sourceId: null` excludes nothing.
- a **`manual` source** neither accounts nor blocks. It has no intake, so the
  absence of a row past the bound is the absence of evidence, not evidence of a
  gap (ADR-0023).

The rest form the **accounting set**, and the verdict needs two things from it: it
is non-empty, and every one of its members accounts for the window. An empty set
means the ledger has looked nowhere, and one member short means a source could
still be holding the receipt.

### The rows are the evidence and the stamp is only its time

Per kind:

- **wallet** — accounted when `s.lastSyncedAt !== null && s.lastSyncedAt >= bound`
  **and** both of that wallet's chains prove the gap (below). The stamp is when
  the walk finished; the rows are what it found. `s.status` is not read at all:
  a failed walk discards the wallet's `addresses` and `utxos` rows
  (`removeWalletChainState`), so an errored wallet has no rows and fails on the
  evidence.
- **strike / coinbase** — accounted when the newest event whose `sourceId` is that
  source has `occurredAt >= bound`. Not `lastSyncedAt`: `field-lists/sources.md`
  makes that the import time, and it advances on an all-duplicate re-import, which
  proves nothing about the export's reach. ADR-0035's second source kind is why
  the accounting set is not "the wallets".
- **anything else** — not accounted.

So `lastSyncedAt` alone is never evidence, and a source with a fresh stamp and no
rows is not a source that looked.

### A chain proves the gap, and the derivation is exact

A chain proves the gap when that wallet's stored `addresses` rows for that chain,
taken in ascending `index` order (the function sorts; it does not trust array
order), end in a run of at least `gapLimit` consecutive rows with `used === false`.
`gapLimit` is the **gap limit** — `UNUSED_ADDRESS_GAP`, 20 — and not the per-chain
**address limit** a walk ran with; the two are different numbers and the stored
`ChainScan.gapLimit` is the second. No rows for the chain, an empty run, a `used`
row at the top, a hole in the run, or `gapLimit < 1` proves nothing.

This is not an approximation of the walk's own outcome, and the reason is worth
writing down because the whole evidence rule stands on it. `walkChain` appends
index `i`, sets its unused run to `used ? 0 : run + 1`, and breaks the moment the
run reaches `G = UNUSED_ADDRESS_GAP`, having stored every index from `0` to `i`.
With `L` the per-chain address limit:

- it ended **complete** ⟹ it broke on the `G`-th consecutive unused row, so the
  stored tail is exactly `G` unused rows — never longer, since the walk would have
  broken earlier. The derivation says complete.
- it ended **`limitReachedBoundaryUsed`** ⟹ the last stored row is used, the
  trailing run is `0`, and the derivation says not complete.
- it ended **`limitReachedBoundaryUnused`** ⟹ it stopped at `L` with a run shorter
  than `G`, and had the run reached `G` at or before index `L − 1` the walk would
  have broken complete instead. The derivation says not complete.
- the boundary case `L === G` with no used address is the one place the cap and
  the break coincide: the walk is both cap-stopped and complete, and the tail is
  `G`. Both readings still agree, because a cap only ever shortens a tail — it
  leaves the walk short of the gap exactly when `L < G`, and when `L === G` it
  lands on the proving address and the walk is complete.

So for the rows one walk wrote, `state === "complete"` **iff** the trailing unused
run is at least `G`. The length of the stored tail *is* the walk's answer rather
than a proxy for it, which is what makes a pure function over stored rows entitled
to say a search completed. The proof is executable, not only asserted: one test
feeds `deriveChain`'s own `walk.addresses` back through the pass and compares the
verdict to `walk.state` over four row sets, including the `L === G` case above.

### A later, narrower walk never downgrades a wallet

`recordAddresses` merges: it `bulkGet`s each row id (`walletId:chain:index`), folds
the incoming row in with `observeAddress` — which keeps `used: stored.used ||
incoming.used` — and `bulkPut`s. A walk never deletes a row (only a failed walk
discards them all), and every walk re-derives from index `0`, so a wallet's stored
set is always a full prefix and its tail is the widest walk's break. A narrower
walk completed later re-proves the tail it can see and leaves the wider one
untouched; it advances the stamp without shrinking the reach. The only thing that
changes the answer is activity a walk observed, which moves a `used` flag and so
moves the break outward.

This matters twice: a wallet whose deeper scan proved a 40-address reach stays
proof after an ordinary 20-address sync, and a stamp advanced by that sync is not
a fresh proof of anything the wider walk did not prove.

### The candidate set

Any candidate leaves the outflow `pending`; only their absence decides. A
candidate is

- a **confirmed** wallet output — `blockHeight` and `blockTime` both non-null, `0`
  a real value — of any wallet, excluding one the outflow's own transaction spent
  (`output.spentByTxid === outflow.txid` when the outflow carries a txid) and
  excluding the wallet's own change of a net-shape spend (ADR-0040);
- a `selfTransferIn` whose `sourceId` is not the outflow's, whatever its pairing
  status — a `pending` one, an `unpaired` one, and a group member's `paired` with
  no recorded counterpart are all candidates, matching the pairing panel's own
  rule (ADR-0037).

Each must fall inside the window — `|candidate.occurredAt − outflow.occurredAt| <=
windowMs`, a wallet output's time being its `blockTime` — and inside the
tolerance — `|outflow.sats − (outflow.feeSats ?? 0) − candidate.sats| <=
toleranceSats`. The comparison is on `sats`, with no currency test:
`settlementCurrency` denominates `amountMinor`, not `sats` (ADR-0034), and
ADR-0027's own candidate rule compares the same two figures with no currency
filter.

Both exclusions are inherited rather than invented, and each only ever makes the
pass *less* willing to write `unpaired`, so a review can read a disagreement
about them as a finding without the change having guessed.

### The write

`{ ...outflow, pairingStatus: "unpaired", updatedAt: now }`: the outflow alone,
every other field carried, `pairedEventId` still `null`, and no event created. The
decisions come back sorted by `id` in code-unit order, never `localeCompare`, so
the answer does not depend on the order of the inputs. The caller applies them
where the receipt pass is already applied (ADR-0032), after that pass's write and
over a freshly read log, so an outflow it just paired is `paired` and this pass
leaves it alone.

## Consequences

- **Completeness is derived, so nothing is stored for it.** No store, no Dexie
  version, no `schema-versions.md` row, no backup member and no
  `field-lists/sources.md` change; `apps/web/src/lib/db/client.ts` is untouched.
  `ChainScan.status` and `ChainScan.boundaryState` stay session state. The cost is
  a read: one `listAddresses` and one `listUtxos` per wallet source per call. The
  pass is idempotent, so a batch's later call finds nothing to write.
- **The evidence is disposable.** A restore or a delete-all clears chain state, so
  a `pending` outflow loses the evidence it had until a walk runs again, while an
  `unpaired` row already written stays — the value is persisted, the reason is
  not. A person restoring a backup therefore keeps verdicts their device can no
  longer re-derive.
- **The gap heuristic has a blind spot, and a newer stamp is not a wider proof.**
  Activity beyond a proven gap is invisible: a receipt that landed past the
  wallet's 20-unused tail is not in the stored rows, so it cannot be a candidate,
  and the wallet still counts as accounted. The same is true of a receipt the
  deeper scan's 100-address limit did not reach (#216). A stamp is never a fresh
  proof: it says when the walk ran, and only the rows say what it saw.
- **Two writers write the same value.** `unpairLedgerEvent` (a person's unlink)
  and this pass both write `pairingStatus: "unpaired"`, and the row carries no
  writer. A row written before #222 cannot be attributed to either, so #222's
  split must treat pre-existing `unpaired` rows as ambiguous rather than as one
  writer's product.
- **A batched movement is not decided.** A movement of n outflows into m < n
  outputs has outflows no single receipt can be its counterpart, so they are left
  `pending` rather than `unpaired`. #280 owns that shape; this pass does not
  guess at it.
- **A source added later does not revert a verdict.** The row is no longer a
  subject, so a wallet or exchange imported afterwards produces no decision about
  it — the verdict stands, a new candidate only lets a person pair it. For #32's
  disposal reading this is the point: `unpaired` now means a completed search
  found nothing, so a disposal may be estimated for it; `pending` still means no
  search completed, and that distinction is the one #32 reads. An `unpaired` row
  is a claim about the moment it was written, not a standing assertion that no
  receipt will ever appear.
- **`packages/core` stays pure** (ADR-0004): the pass is one synchronous function
  taking the log, the sources, each wallet's stored rows and outputs, the two
  ADR-0027 parameters, the gap limit and `now`. It reads no clock, store, DOM or
  network, and mutates neither its inputs nor their elements.
