# ADR-0031: A walk that has not proven its gap offers the deeper scan

- Status: Accepted
- Date: 2026-10-22
- Issues: none. Found while proving ADR-0030 against a real wallet.

## Context

The glossary gives a finished walk three outcomes: **complete** when the
20-address gap was proven, **limit reached, boundary address used**, and **limit
reached, boundary address unused**. It says of the last two that "used funds may
sit beyond the derived range, which is the warning the scan reports" — so both
are the same warning, and both are the case the deeper scan exists for.

The row did not offer it for both. `wallet-summary.ts` derived `offersDeeper`
from whether the *last scanned address* was used, so only the second outcome got
the control. That is not the same question as whether the gap is proven, and the
difference is not narrow: with a 20-address limit, a walk that meets any used
address at all cannot reach 20 consecutive unused addresses, so it can never
prove its gap and always stops on an unused tail. Every wallet with history
therefore landed on the third outcome with the warning and no way to act on it —
including the Trezor wallet whose three used addresses sit at index 0, 1 and 2,
whose row read "40 addresses · 3 outputs · 4,457,208 sats" with only **Sync now**
beside it.

## Decision

### The control follows the gap, not the last address

`WalletChainSummary` reports `gapProven` per chain and `offersDeeper` is true
when at least one chain has not proven its 20-address gap. `gapProven` replaces
`boundaryUsed`, which nothing outside the summary read; a chain is proven when
its highest used address is followed by `UNUSED_ADDRESS_GAP` stored unused
addresses, or when it holds no used address and at least that many unused ones.

### It is derived, never persisted

ADR-0026 makes chain state derived, and the stored address rows are exactly the
addresses the walk queried (ADR-0029), so the trailing unused run is recoverable
from them. `gapProven` is computed in `wallet-summary.ts` from the rows already
read, and no schema version, field or migration is introduced. A row set written
by an earlier walk answers the question the same way.

### Nothing is offered at the deeper scan's own limit

A chain holding `DEEPER_ADDRESS_LIMIT` (100) rows and still unproven offers
nothing: a second deeper scan re-queries to the same 100 and reports the same
answer (ADR-0029), and progression beyond 100 is #216. The warning stands; the
control does not pretend otherwise.

## Consequences

- A wallet scanned at the 20-address limit, whichever address the limit landed
  on, offers the deeper scan that can prove or extend its walk.
- The row's summary and the scan's own boundary statement now agree: a warning
  that funds may sit beyond the derived range comes with the way to look.
- The deeper scan is offered while it can change the answer and not after, so
  the control cannot be pressed for a result it cannot produce.
- `gapProven` and `boundaryUsed` were two names for different questions; the
  summary now carries the one its consumer asks.
