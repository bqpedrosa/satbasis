# ADR-0052: A spend whose net figure could not be derived is counted

- Status: Accepted
- Date: 2026-11-13
- Issues: #266, #358. Supersedes ADR-0040 by name and clause, and nothing else
  in it: §"The figure is the sats that left the wallet"'s closing sentence, which
  kept the below-zero residue unreported and pointed it at #266; §"The shape is
  an identity over the rows in hand"'s closing "#248 and #266" bound on where
  that shape's correct reading lives; its §Non-goals bullet on a derivation below
  zero; and the "#266 owns it" ticket pointer in §"An own output is never a
  receipt candidate for the net shape", which reads "#358 owns it" from here
  with the rule itself standing. Supersedes ADR-0051's §Non-goals bullet on
  #266's residue, which this decision makes false. Adds to: ADR-0004, ADR-0026,
  ADR-0027, ADR-0032, ADR-0036, ADR-0041, ADR-0044, ADR-0046, ADR-0049.

## Context

ADR-0040's derivation floors a spend's `sats` at the sum of the spent rows when
the net figure would be negative, and records the floor as a residue nothing
reports: the producer writes the gross figure and the row is indistinguishable
from one whose figure was derived. The floor is reachable in two shapes — a
co-spend another party's input funded, and a spend whose `spent` side is
incomplete — and #264 deferred both here.

The two shapes produce identical stored rows and therefore identical sums. A
stored spent row of 100 000 with `spentFeeSats` 500 and one own output of the same
transaction at 104 500 yields the same floor whether a foreign input funded the
co-spend or a 4 500 own coin sits at an address the walk never reached; what
distinguishes the stories is either another party's value or the wallet's own
unseen row, and neither is stored (ADR-0026, ADR-0040 §"The shape is an identity
over the rows in hand"). So nothing derived from the rows can name which shape
occurred, and a copy that named one would assert a cause the rows do not carry —
the class of copy ADR-0050 §"The remainder is named for what it is" refused one
record earlier.

## Decision

### The floor shape is reported as one count

`deriveUnderivedSpends` in `packages/core/src/chain-state/wallet-spend.ts` reads
the stored rows, runs the one shared `deriveWalletSpendFigure` per spending
transaction per wallet, and keeps the `floor` shapes. Each entry is the txid and
the derivation's two operands — `{ txid, spentSats, ownSats }` — and nothing
else: no wallet id, no fee, no shape name and no cause. The wallet pass carries
them as `WalletPassDecisions.underivedSpends`, computed from `options.outputs`
before and independently of the write guards, so a pass that writes nothing
reports exactly what a scan reports.

Home renders one aggregated warning of the kind `underivedSpend`: id
`underived-spend`, `sourceId` and `label` null, `count` the number of distinct
spending transactions whose reading is the floor, absent at zero, linking to
`/activity`. Two stored wallet copies over one descriptor count the transaction
once, and the entries' sums come from the copy under the lowest wallet id that
derives the floor, so the report is deterministic.

One copy, `Portfolio.warnings.underivedSpend`, is an ICU plural over `{count}`
that names the relation only: **how many transactions could not be derived**. It
names no co-spend, no unwalked history, no fee and no shape. This amends
`#266`'s "so a person can see which of the two shapes it was": a person sees how
many transactions could not be derived, never which. The two sums are pinned by
the unit suite and reach no person.

### The figure does not move

ADR-0040's rule order 3 stands: a below-zero subtraction keeps `sats` as the sum
of the spent rows and `feeSats` as the transaction's fee. The two operands this
record reports come from the same derivation that returns the figure, so no
caller re-sums them (ADR-0040 §"The derivation is one function"). The producer,
the version-6 upgrade and every stored figure are untouched.

### The floor shape's candidacy is ADR-0040's and is not narrowed here

ADR-0027's candidate rule — not the shape — decides pairing: `isCandidate`
accepts an own output when `|movedSatsOf(outflow) − output.valueSats|` is within
`toleranceSats` (10 000), so only a residue inside the band pairs, and exactly
those rows carry both stories. The floor shape keeps today's candidacy: the net
shape alone is filtered, and a floor figure is the gross figure the rule already
measured.

Narrowing it would leave a self-spend whose `spent` side is incomplete unable to
pair its own change: the outflow would stay `pending`, and `isCandidate` requires
`pairingStatus === "pending"`, so an outflow that has gone `unpaired` never pairs
again automatically and a later walk could not repair it (ADR-0042). The
co-spend's misreading is bounded by the band and is the one story no later row
can disambiguate. **#358** owns the revision of that rule, and the outflow
detail's line carrying the two sums and the fee at `/activity`.

### What it shows and what it does not

ADR-0040's stated bound stands: a cross-party co-spend whose foreign input equals
the foreign-paid output satisfies the identity and reads as a self-transfer. This
report shows that shape nothing, because it produces no floor and no residue. A
co-spend whose foreign values differ by more than the band moves the derivation
below zero and is counted; the report says that the figure could not be derived
and stops there.

### Nothing is stored

The count is derived from rows Home can read (ADR-0046). No Dexie version, no
`LedgerEvent` field and no backup payload member is added (ADR-0019, ADR-0026).
Chain state is disposable and a restore clears it, so after a restore the rows
are gone and the warning is absent rather than wrong, while the floored `sats`
the restored events carry remains (ADR-0021).

## Consequences

- `packages/core/src/chain-state/wallet-spend.ts` holds the report:
  `deriveWalletSpendFigure` returns `spentSats` and `ownSats` beside `shape`,
  `sats` and `feeSats`, `indexWalletSpendRows` is the one per-txid index the
  producer's candidacy and the report share, and `deriveUnderivedSpends` is the
  one reading of the floor shape. `WalletPassDecisions` carries
  `underivedSpends`.
- `apps/web/src/lib/portfolio-snapshot.ts` appends the warning beside
  `syncError`, from the chain-state collection the hook reads; a pending or
  failed chain-state read yields no snapshot and therefore no warning, never a
  zero count.
- `packages/core/src/chain-state/wallet-spend.test.ts` pins the report:
  "C4, C5 — reports the spent-rows sum and the own-outputs sum", "C6 — carries
  the txid and the two sums and nothing that names a story", "C7 — reports
  nothing for a self-transfer or a net shape", "C8 — reports nothing when no
  spent row carries the fee", "C14 — counts one transaction once across two
  copies of its rows", "C14 — takes the sums from the lowest wallet id that
  derives the floor", and "C19 — returns the same entries when applied again to
  the same rows".
- `packages/core/src/chain-state/spend.test.ts` pins the pass: "C1 — keeps the
  floor figure while the pass reports the underived spend", "C2 — reports the
  underived spend beside an outflow that already exists", "C2 — reports the
  underived spend at a source the election does not write" and "C15 — counts a
  floor-shaped transaction whose own output paired".
- `apps/web/src/lib/portfolio-snapshot.test.ts` pins the count and its
  consequence: "counts the transactions whose net figure could not be derived",
  "counts one transaction once across two copies of its rows", "carries no
  underived warning for complete rows" and "carries no underived warning when no
  chain-state row survives a restore". `apps/web/src/app/(app)/_components/portfolio-warnings.test.tsx`
  pins the copy: "renders the one pinned copy for one transaction and for many".
- `apps/web/src/app/(app)/_lib/portfolio-warning-producers.test.tsx` gains
  `chainState: underivedRows()` in its "produces every warning kind the contract
  declares" case, so `underivedSpend` is produced beside the other four.
- `docs/design/field-lists/home.md` records the kind's row, its copy and its
  target, the chain-state input and the count of five.
- `pnpm --filter @zk-sats/core test:unit` and `pnpm --filter @zk-sats/web
  test:unit` carry all of the above from a fresh checkout.

## Non-goals

- The two sums and the fee on the outflow's detail at `/activity`, and any
  narrowing or re-tuning of the floor shape's candidacy — #358.
- Completing a spend's `spent` side by walking history the wallet never walked —
  #245 (epic #337).
- Conserving one transaction across two wallet sources — #249.
- Guessing which of the two stories a floored row is, or writing two events for
  one transaction.
- Storing the residue as a Dexie version, an event field or a backup member
  (ADR-0046, ADR-0026, ADR-0019).
- Moving `sats` or `feeSats` off the floor figure (ADR-0040 rule order 3).
