# ADR-0089: A dismissed transfer is a person's claim

- Status: Accepted
- Date: 2026-12-03
- Issues: #222
- Reads: ADR-0007 (the three pairing states and their meanings), ADR-0022 (an
  inbound row is a `pending` `selfTransferIn`, and the two clauses naming what a
  person's unlink writes), ADR-0042 (the completed search's `unpaired`, its
  `pending` subject and its evidence rule), ADR-0053 (`unpaired` is final and
  the accounting reads it as a disposal), ADR-0027 (the receipt producer's
  candidate rule and its re-decision of a receipt it wrote), ADR-0037 (a group
  member reads `paired` with a null link), ADR-0033 §"The pending reading" (what
  a provisional outflow consumes), ADR-0014 (a re-import merges only
  source-owned fields), ADR-0062 (a value a predating build cannot parse is
  refused rather than stripped), ADR-0019 with
  `docs/design/schema-versions.md` (the schema ladder), ADR-0041 (the
  `pendingOutflow` warning) and `docs/design/glossary.md` (**Pairing status**,
  **Lot**, **Source-owned field**, **Backup file**)
- Answers: #200's "`unpaired` is written when a completed search finds no match"
  as a statement about a *person's* unlink — it is not a search's outcome, and
  this record gives it its own value. ADR-0042's and ADR-0053's meanings for
  `unpaired` are neither amended nor superseded; the three states stay the
  search's. No accepted record is edited.
- Supersedes: eight clauses in six accepted records, each of which states the
  value `unpairLedgerEvent` writes for a person's unlink or builds a rule on it.
  Nothing in ADR-0022, ADR-0027, ADR-0033, ADR-0037, ADR-0041 or ADR-0042 is
  edited, and no rule any of them states about `unpaired` moves.

  1. ADR-0022 §"Rejected readings"' first bullet
     (`docs/design/adr/0022-an-inbound-strike-row-is-a-pending-self-transfer.md:52-56`),
     the clause at `:53-55`:

     > asserts a completed counterparty search that never ran, and collides with
     > the value `unpairLedgerEvent` writes when a user unlinks a pair.

     §Decision 1's writer writes `dismissed`, so the collision the bullet names
     does not exist; its second ground is displaced and its first — "it asserts
     a completed counterparty search that never ran" — carries the rejection
     alone. The rejection stands: an import writes `pending`.

  2. ADR-0022 §"`pending` only, and ADR-0007", the clause at `:71-72`:

     > `unpaired` remains the value `unpairLedgerEvent` writes and the value
     > #33's heuristic will write when a completed search finds nothing.

     Displaced by §Decision 1: `unpaired` is the value a completed counterparty
     search writes — ADR-0042's pass in
     `packages/core/src/chain-state/produce.ts` — and
     `unpairLedgerEvent` writes `dismissed`.

  3. ADR-0033 §Decision
     (`docs/design/adr/0033-lots-are-read-from-the-event-log.md:105-108`), the
     clause at `:105-107`:

     > `unpaired` is reachable in the product, not only by fixture: no
     > *completed counterparty search* writes it before #200, but
     > `unpairLedgerEvent` does, when a user unlinks a pair from the Activity
     > detail sheet (ADR-0022, ADR-0032).

     Displaced by §Decision 1: the unlink writes `dismissed`, and the status
     stays reachable because the completed search writes it, which is the
     writer the clause says does not exist before #200. The sentence's
     conclusion, that the reading below is the same whoever wrote the status,
     stands for `unpaired`.

  4. ADR-0033 §"Opening a lot"'s unresolved-inflow row, at `:117`:

     > `selfTransferIn`, unresolved (`pending`, `unpaired`, or a broken pair)

     Displaced by §Decision 3: the enumeration gains `dismissed`, which reaches
     `openUnresolvedInflow` and opens the same null-basis `unknown` lot.

  5. ADR-0041 §"One walk member, and the two warnings' populations"
     (`docs/design/adr/0041-the-breakdown-has-two-unknown-buckets.md:135-138`):

     > `pendingOutflow`, counted in the events the lot walk sums into
     > `pendingOutflowSats` — a `pending` `selfTransferOut`, plus a `paired` one
     > whose counterpart is missing; group members and `unpaired` outflows are
     > not in it — absent at zero.

     Displaced by §Decision 3: the population gains a `dismissed` outflow,
     whose sats the walk sums into `pendingOutflowSats`, while "group members
     and `unpaired` outflows are not in it" stands.

  6. ADR-0042 §Consequences
     (`docs/design/adr/0042-a-completed-search-marks-an-outflow-unpaired.md:217-221`),
     the clause at `:217-219`:

     > **Two writers write the same value.** `unpairLedgerEvent` (a person's
     > unlink) and this pass both write `pairingStatus: "unpaired"`, and the row
     > carries no writer.

     Displaced by §Decision 1 and 2: one writer writes `unpaired` from here on —
     this pass — and the unlink writes `dismissed`, so a `unpaired` row written
     after this change is the search's alone. The bullet's conclusion stands,
     and is what #222 answers: a row written *before* #222 carries no writer and
     is treated as ambiguous rather than as either writer's product.

  7. ADR-0027 §"Candidate selection and the two parameters"
     (`docs/design/adr/0027-a-wallets-outputs-become-ledger-decisions.md:177-178`):

     > An `unpaired` or `paired` transfer is never a candidate, so a scan cannot
     > undo a pairing or the value `unpairLedgerEvent` writes when a user unlinks
     > one.

     Displaced by §Decision 2 as to the value it names: the candidate stays
     `pending`, so a scan cannot undo a pairing or `dismissed` either, and the
     guarantee holds with `dismissed` in the clause's place.

  8. ADR-0037 §"Ungrouping is total, and unlink dissolves a pair only"
     (`docs/design/adr/0037-one-movement-may-be-many-events.md:250-253`), the
     clause at `:250`:

     > `unpairLedgerEvent` dissolves a pair only: it keeps its `unpaired`
     > reading, writes no group, and never touches a group member.

     Displaced by §Decision 1: the reading it keeps is `dismissed`. "Dissolves a
     pair only", "writes no group", "never touches a group member" and the
     sentence that follows about the two Activity affordances all stand.

## Context

ADR-0007 gives a transfer three pairing states and three meanings: `pending` is
"no counterparty search has completed", `unpaired` is "a completed search matched
nothing", `paired` is a match. `unpaired` is not a neutral value. ADR-0042 writes
it when the evidence is complete, ADR-0033's lot walk consumes the outflow's lot
and realises, and ADR-0053 makes the verdict final: an outflow that has gone
`unpaired` never pairs again automatically.

`unpairLedgerEvent` (`packages/core/src/ledger/index.ts`) wrote that same value
for a person's claim, on both sides of the pair, and refused only when the target
was not already paired. A person whose intent was "that pairing was wrong" was
recorded as having said "a completed search found nothing, these sats left my
control": the holdings and the cost basis dropped, and no later evidence could
undo it because the pass subjects only `pending` outflows. That is #338's
finding, and its decision — before this change — is that the three states remain
the *search's* outcome and a person's claim gets its own value.

## Decision

`PAIRING_STATUSES` (`packages/core/src/contract/index.ts`) gains a fourth value,
`dismissed`, and `ledgerEventSchema`'s transfer shape carries it to every stored
row, port return and backup member that parses an event. Nothing else about the
log changes.

1. **The manual unpair writes the claim.** `unpairLedgerEvent` writes
   `pairingStatus: "dismissed"` on both sides of a paired transfer, clears
   `pairedEventId` on both and stamps `updatedAt`. Its refusal stays exactly
   `pairedEventId === null`, so an unpaired row, an already-`dismissed` row and a
   group member (ADR-0037's `paired` with a null link) all return the log
   unchanged.
2. **`dismissed` is a person's claim, not a search's outcome.** No producer writes
   it and no producer re-decides it. The unpaired pass's subject stays
   `isPendingOutflow` — `pairingStatus === "pending"` — so a `dismissed` outflow is
   never re-decided however complete the window's evidence is (ADR-0042). The
   receipt producer's candidate rule stays `isCandidate` — a `pending` outflow
   with no link — so a confirmed output is never paired to a `dismissed` outflow,
   and a stored receipt the producer would otherwise re-decide is written by no
   path once it is not a re-decidable `unknownBasisAcquisition` (ADR-0027). "The
   pass never overwrites a claim" binds both producers, not only the one #222
   named.
3. **The accounting reads the claim as provisional.** The lot walk's outflow
   branch fires only on `paired` (a broken pair) and on `unpaired` (a consumed
   lot), so a `dismissed` outflow consumes nothing, realises nothing — the fee
   included — adds its sats to `pendingOutflowSats`, names its id in
   `pendingOutflowEventIds` and adds no `brokenPairEventIds` entry (ADR-0033
   §"The pending reading"). Home's `pendingOutflow` warning counts it once,
   through the same `pendingOutflowEventIds` the walk produces, and still targets
   `/activity` (ADR-0041). A `dismissed` inflow reaches `openUnresolvedInflow` and
   opens the same null-basis `unknown` lot every unresolved inflow opens, so the
   receiving side's sats stay counted too: writing the value on both sides of a
   pair would otherwise let the outflow's sats stay while the inflow's left.
4. **The claim is reversible where it was made.** The pair panel still offers a
   `dismissed` row as a counterpart, because candidacy is `pairedEventId === null`
   and not a status, and a manual pair writes `paired` with reciprocal ids over
   it. The group panel does not offer it and cannot write it into a group, because
   a group member is an open transfer — a `pending` outflow, a `pending` inflow or
   a `paired` inflow with a null link — and a `dismissed` row is none of the three
   (ADR-0037).
5. **A re-import cannot take the claim back.** `pairingStatus` and
   `pairedEventId` are local-owned fields, so `mergeImportedEvents` spreads the
   stored event and overwrites only source-owned fields; an incoming Strike row
   re-sent as `pending` keeps the stored `dismissed` and its null link (ADR-0014).
6. **No `.zksats` format version moves.** The value sits inside the existing event
   member and no member is added or changed, so the format version does not
   change. A predating build parses the member through `ledgerEventSchema` and
   refuses a `pairingStatus` `PAIRING_STATUSES` does not name, which is a refusal
   rather than a strip (ADR-0062's pattern): the older reader fails the restore
   instead of silently dropping the claim.
7. **No Dexie version is taken.** An enum value declares no store, indexes nothing
   and rewrites no stored row, so ADR-0019's ladder and
   `docs/design/schema-versions.md` gain nothing.
8. **The mirror gap is filed, not built.** A `pending` outflow a person *does*
   mean as a disposal — "these sats left my control, stop asking" — is a second
   value and a second affordance. It is filed as **#494**, carrying its acceptance
   criteria, its out-of-scope section and a readiness marker; this change writes
   no affordance, no value and no test for it, and opens no second issue.

## Consequences

- The contract carries the value: `packages/core/src/contract/index.ts`'s
  `PAIRING_STATUSES` and the `z.enum` over it in `transferEventShape`.
- `packages/core/src/ledger/index.ts`'s `unpairLedgerEvent` writes `dismissed` and
  clears the link, held by `packages/core/src/ledger/index.test.ts` — "clears both
  sides of an existing pair" and "refuses an unpaired, a dismissed, or a
  group-member target".
- The stored write persists it and a later read returns it, held by
  `apps/web/src/lib/db/ledger-mutations.test.ts`'s
  `describe("unpairStoredLedgerEvents")` — "clears both sides of a stored pair".
- The unpaired pass emits nothing for the claim, held by
  `packages/core/src/chain-state/produce-unpaired.test.ts` — "C2 — never revisits a
  paired or unpaired outflow, nor another event type", whose control is a
  `pending` outflow the same window does decide.
- The receipt producer neither pairs to the claim nor re-decides a stored receipt
  over it, held by `packages/core/src/chain-state/produce.test.ts` — "accepts only
  a pending withdrawal with no link", whose dismissed fixture yields a receipt of
  its own, and "writes nothing over an event that carries the claim", whose
  control is the re-decidable receipt at the same output id and whose asserted
  decision is the empty list.
- The accounting reads it as provisional on both sides of the pair, held by
  `packages/core/src/accounting/compute-lots.test.ts` — "reads a dismissed outflow
  as provisional and opens a lot for a dismissed inflow".
- Home counts it once, held by `packages/core/src/accounting/composition.test.ts`
  — "counts a dismissed outflow once in the pending-outflow warning" — and by
  `apps/web/src/app/(app)/_lib/portfolio-warning-producers.test.tsx`'s "counts a
  dismissed outflow once in the pending-outflow warning"; the `/activity` target
  is `apps/web/src/app/(app)/_components/portfolio-warnings.tsx`'s kind map, held
  by `apps/web/src/app/(app)/_components/portfolio-warnings.test.tsx`.
- The pair panel offers the claim and a hand pair re-pairs it, held by
  `apps/web/src/app/(app)/activity/_lib/activity.test.ts` — "offers a dismissed
  transfer of the opposite direction" — and
  `packages/core/src/ledger/index.test.ts` — "pairs a dismissed transfer again".
  The group panel refuses it, held by the same web file's "never offers a
  dismissed row as a group candidate" and by
  `packages/core/src/ledger/group.test.ts` — "refuses a dismissed outflow and a
  dismissed inflow".
- A re-import keeps the claim, held by `packages/core/src/ledger/merge.test.ts` —
  "keeps a stored dismissed status and its cleared link through a re-import".
- The backup carries the claim at the unchanged format version and refuses an
  unknown status, held by `apps/web/src/lib/backup/restore.test.ts` — "restores
  every field of every event variant", which reads the restored file's header as
  the literal `4` — and by `apps/web/src/lib/backup/payload.test.ts` — "refuses a
  pairing status the contract does not name"; `BACKUP_FORMAT_VERSION` in
  `apps/web/src/lib/backup/codec.ts` is still `4`.
- The value has a label and the claim has a sentence, both from
  `apps/web/messages/en.json` (`Activity.dismissed`, `Activity.unlinkConsequence`),
  held by `apps/web/src/app/(app)/activity/_components/ledger-table.test.tsx` —
  "renders a dismissed transfer's own badge" — and by
  `apps/web/src/app/(app)/activity/_components/ledger-event-detail.test.tsx` —
  "tells the person the sats stay counted when unlinking" — and in the browser by
  `apps/web/playwright/activity.spec.ts`'s "unlinks a paired transfer and the
  dismissed badge survives a reload", which reads `Dismissed` 0 and `Unpaired`
  2 before the unlink, `Paired` 0, `Dismissed` 2 and `Unpaired` 2 after it, and
  the same three readings after a reload.
- The three states keep ADR-0007's meanings, `unpaired` keeps ADR-0042's and
  ADR-0053's — the fourth value is `packages/core/src/contract/index.ts`'s
  `PAIRING_STATUSES`, which `packages/core/src/ledger/index.test.ts`'s
  "clears both sides of an existing pair" reads — and none of ADR-0007, 0022,
  0027, 0033, 0037, 0041, 0042, 0053 or 0062 is edited; the clauses this change
  displaces in six of them are named under `Supersedes:`, with what replaced
  them.
- No Dexie version and no `.zksats` format version is taken:
  `apps/web/src/lib/db/client.ts`'s ladder and `BACKUP_FORMAT_VERSION` end where
  they ended, and `docs/design/schema-versions.md` gains no row.
- The mirror gap lives at **#494** and is not built here: no fifth value joins
  `PAIRING_STATUSES` in `packages/core/src/contract/index.ts`, no disposal control
  sits in `apps/web/src/app/(app)/activity/_components/ledger-event-detail.tsx`
  beside its classify and unlink controls, and this change opens no issue of its
  own.
