# ADR-0091: A declared disposal consumes the outflow's lots

- Status: Accepted
- Date: 2026-12-03
- Issues: #494, #338
- Reads: ADR-0007 (the three `pairingStatus` meanings and its literal union),
  ADR-0042 (the completed search's writer, its `pending` subject and finality),
  ADR-0053 (`isCandidate` requires `pending`, and an automatic search never
  re-pairs an outflow it left), ADR-0033 (the consuming table and the pending
  fall-through), ADR-0041 (the `pendingOutflow` population), ADR-0014
  (`pairingStatus` and `pairedEventId` are local-owned), ADR-0027 (`isCandidate`
  is the receipt producer's subject), ADR-0037 (`isOpenOutflow` and group
  members), ADR-0088 (the realising list and its `unpaired` shape), ADR-0043
  (`null` is absent, never `0`), ADR-0019 and ADR-0046 (nothing derived is
  stored), ADR-0020 (the `.zksats` format), ADR-0062 (a value a predating build
  cannot parse is refused rather than stripped)
- Answers: #338's decision that a person's claim needs a value of its own, beside
  the search's three. Names #222's `dismissed` as the sibling claim on the same
  enum member's line: whichever lands second rebases rather than inventing the
  other's value. No accepted record is edited.

## Context

ADR-0007 makes a `selfTransferOut`'s three pairing states the automatic search's
outcome: `pending` before one completes, `paired` when a counterpart is found,
`unpaired` when a completed search finds none. `unpaired` is a disposal and
consumes its lots (ADR-0042, ADR-0053).

The mirror case has no value. A person who knows a `pending` outflow left their
control for a third party — a send read as a self-transfer, a withdrawal to
someone else — can only wait for a completed search to write `unpaired`. Where
no search ever completes, the sats stay counted as theirs and no lot is
consumed. Writing `unpaired` by hand would make the claim a search makes: that a
completed search found nothing. #338 decided the claim needs its own value, and
#494 is where it is built.

## Decision

**`"disposed"` joins `PAIRING_STATUSES` in
`packages/core/src/contract/index.ts`**, beside `pending`, `paired` and
`unpaired`, so `PairingStatus` and every `z.enum` over it carry the value. It is
a past participle like its neighbours and reads as the claim it records: this
outflow left the person's control, and no search decided it. It is not the
transfer type `disposal`, whose event a source reports; a `disposed` row is a
`selfTransferOut` read as one by a person's claim.

### The single writer is a person's declaration

`declareLedgerDisposal(events, eventId, now)` in
`packages/core/src/ledger/index.ts` sits beside `unpairLedgerEvent`. Its subject
is exactly a `selfTransferOut` whose `pairingStatus` is `pending` and whose
`pairedEventId` is `null`. On that subject it writes `pairingStatus: "disposed"`,
leaves `pairedEventId` `null` and stamps `updatedAt`; every other subject — a
`paired` row, an `unpaired` row, a group member (which is `paired`), a
`pending` `selfTransferIn`, a non-transfer, an id that does not resolve —
returns the log unchanged.

No pass writes the value. `isCandidate` (`packages/core/src/chain-state/produce.ts`)
and `isPendingOutflow` require `pending` with a null link, so
`produceWalletOutputDecisions` pairs no output to a `disposed` outflow and
`produceUnpairedOutflowDecisions` emits no decision for it. A statement
re-import cannot take the claim back either: `pairingStatus` and
`pairedEventId` are local-owned (ADR-0014), so `mergeImportedEvents` spreads the
stored event and keeps both while a source-owned field updates.

### The walk reads it as a disposal

The lot walk's outflow branch (`packages/core/src/accounting/walk.ts`) consumes
on `unpaired` and falls through to `pendingOutflowSats` /
`pendingOutflowEventIds` for everything else. The declaration is consumed by the
same call: `consume(state, event, event.sats, walk.strategy)`, the gross figure
with the fee already inside it and never added, exactly as `unpaired` and a
source-reported `disposal` are. Because the walk is the whole reading, the
consequences follow at once (ADR-0033, ADR-0088):

- the holdings and the cost basis drop by the outflow's draw;
- the row leaves `pendingOutflowSats` and `pendingOutflowEventIds`, so
  `composePortfolio`'s `pendingOutflow` warning stops counting it (ADR-0041);
- `realisedPnl` carries exactly one row for it with `proceedsMinor: null` and
  `gainMinor: null` — a transfer carries no `amountMinor` (ADR-0012), so nothing
  is struck from an invented consideration and `null` is absent rather than
  `0` (ADR-0043) — while a `pending` outflow in the same log carries none.

Nothing is stored for that reading. The lots, the realisation and the warning's
population are derived on every read, so undoing the claim costs no stored state
(ADR-0019, ADR-0046).

### The claim is reversible, and only by a person

The automatic search is final only for itself. `pairLedgerEvents` re-checks the
null link and the reciprocal direction, not the pairing status, and
`getPairCandidates` admits a transfer with no recorded counterpart, so a
`disposed` row is still offered by the pair panel and a manual pair writes
`paired` and the reciprocal ids over it. The reversal is read back as an ordinary
movement, with the row gone from `pendingOutflowEventIds` and its sats no longer
consumed.

A declaration returns to `pending` through no control. The unlink that follows a
re-pair writes `unpaired` on this tree — `dismissed` once #222 lands — which is
the gap #222 owns and this change does not close (its own out-of-scope names
ADR-0042).

A group write cannot absorb the declaration either: a group member is an open
transfer, `isOpenOutflow` (`packages/core/src/ledger/group.ts`) requires
`pending`, and `groupLedgerEvents` answers `invalid` for a `disposed` outflow.
So neither producer and neither of a person's other two writes re-decides the
claim.

### The screen

Activity's detail sheet offers one control, gated by `isOpenOutflow(event)` — a
`pending` `selfTransferOut` with a null link, never a `pending` inflow, a
`paired` row or an `unpaired` row — with copy stating the consequence: the sats
stop being counted as the person's and nothing is recorded as a sale. It writes
through `declareDisposalStoredLedgerEvent` in
`apps/web/src/lib/db/ledger-mutations.ts`, which reads the log, runs the pure
writer, upserts, and reports a refusal at the control through `StorageWriteError`
(ADR-0028). The hook that calls it, `useDeclareDisposal`, invalidates `ledger.all`
alone, which is the store the write changed (ADR-0054). The row renders its own
badge from `Activity.disposed`, "Disposed".

### The file, and a build that predates the value

No Dexie version and no `.zksats` format version moves: a value declares no
store and rewrites no row, and the payload schema is built from
`ledgerEventSchema`, so the value round-trips at format version 4 with no member
added (ADR-0019, ADR-0020). A build that predates the value refuses the file at
`ledgerEventSchema` rather than stripping the claim; on this tree the payload
schema's `ZodError` maps to `RestoreError("corrupt")` in
`apps/web/src/lib/backup/restore.ts`, so the older build reports a corrupt file
where the newer value would report an unsupported one (ADR-0062).

## Consequences

- **The writer and its refusals.** `packages/core/src/ledger/index.test.ts`'s
  "declares a disposal on a pending outflow and refuses every other subject"
  asserts the declared row's value, null link and newer stamp against unchanged
  copies of each refused subject, and "reverses a declared disposal by pairing
  the row" asserts the reversal.
- **The walk.** `packages/core/src/accounting/compute-lots.test.ts`'s "consumes a
  declared outflow exactly as an unpaired outflow of the same sats" and
  `packages/core/src/accounting/realised-pnl.test.ts`'s "realises a declared
  outflow with no proceeds and no gain" hold the two figures a reader sees.
- **The producers.** `packages/core/src/chain-state/produce.test.ts`'s "pairs no
  output to a declared outflow while the same window pairs a pending one",
  `produce-unpaired.test.ts`'s "emits no unpaired decision for a declared
  outflow", `packages/core/src/ledger/merge.test.ts`'s "keeps a declaration when
  the source re-sends the pending row" and "keeps a declaration while a
  source-owned field updates", and `packages/core/src/ledger/group.test.ts`'s
  "refuses a declared outflow as a group member".
- **The web seam.** `apps/web/src/lib/db/ledger-mutations.test.ts`'s "writes a
  declaration to Dexie and a later read returns it",
  `apps/web/src/hooks/use-ledger-mutations.test.tsx`'s "invalidates the ledger
  feed after a declaration", the detail sheet's "offers the declaration on a
  pending outflow and on nothing else", the table's "reads a declared outflow as
  its own badge", and `apps/web/src/app/(app)/activity/_lib/activity.test.ts`'s
  "offers a declared outflow as a pair candidate of the opposite direction".
- **The file.** `apps/web/src/lib/backup/restore.test.ts`'s "round-trips a
  declared disposal at format version 4" and "refuses a payload that decrypts
  but does not match the schemas", the second reading an unnamed
  `pairingStatus` as `corrupt`, and `payload.test.ts`'s "rejects a pairing status
  the enum does not name".
- **The browser case.** `apps/web/playwright/activity.spec.ts`'s "declares a
  pending outflow and reverses the claim by re-pairing" drives the declaration,
  the badge and the reversal across a reload.
- **The specification.** `docs/design/glossary.md`'s **Pairing status**,
  **Disposal**, **Self-transfer**, **FIFO and the lot strategy**, **Realised
  P&L** and **Backup file**, and `docs/design/field-lists/activity.md`, `home.md`
  and `consolidated.md`, state the same reading.
- **Nothing stored and no accepted record edited.** No Dexie version, `.zksats`
  member, repository port, `apps/api` route or stored shape changes. This record
  supersedes nothing; it answers #338 and names #222's sibling claim.

## Non-goals

- Realised P&L as a rendered figure. The declared outflow realises in the walk;
  no gain surface is built here, and the work is the debt window's.
- The withhold band for a batched movement (#280).
- The `dismissed` value, its record and its renumbering (#222).
- A control that returns a declaration to `pending`, and the unlink that follows
  a reversal (#222).
- Changing what `unpaired` means or who writes it (ADR-0042, ADR-0053).
- Re-deciding a declaration from a later search: it is a person's claim,
  reversible only by the person.
- A Dexie version or a `.zksats` format-version change (ADR-0019, ADR-0020).
