# ADR-0023: A source is an account; a feed is an intake

- Status: Accepted
- Date: 2026-10-18
- Issues: #161, #143, #162, #166, #169
- Supersedes: the field lists in ADR-0014 only — `sourceId` and `sourceLabel`
  are added to the local-owned list. ADR-0014 is not edited.

ADR-0016's Context describes "a `Source` of kind `strike-api`", and ADR-0020
lists "the persisted key for each `strike-api` source". Both clauses are
overtaken by this record's vocabulary and are not edited: the log is
append-only, and those records remain accurate descriptions of the code at
their dates. ADR-0014 states that `makeLedgerEventId(sourceKind, externalId)`
is unchanged; this record overtakes that clause in signature while keeping the
id it computes, and does not edit it.

## Context

A Strike user exports one statement per month. Importing the second statement
through Sources created a second `sources` row, because the add flow treated
each import batch as a new source. The reproduced database held two Strike
sources with 220 events pinned to the first, and removing either one left
events pointing at nothing (#166). The old kind vocabulary —
`strike-api`/`strike-csv`/`wallet`/`manual` — named the *feed* in the kind, so
one account with both an API key and a statement could not be one source by
construction.

The question is what a `Source` is. Three shapes were considered:

1. Keep the four kinds and add a rule that a CSV import finds the account row.
   With no account identity on the row, the rule has to invent one (a label
   match), and holds only while labels are unique and unchanged.
2. Make `Source` the account: `strike`, `wallet`, `manual`. An API key and a
   statement are intakes that address an account, existing or new.
3. Make the statement its own stored record, join it to the account, and add a
   Dexie version, a statement store and a backup member.

## Decision

### D1 — the source is the account; feeds are intakes

`SOURCE_KINDS` is `strike`, `wallet`, `manual`. A `strike` account may hold an
API key, statements, or both; either intake addresses an existing `strike`
account or creates one. `INTAKE_KINDS` is its own union — API key, statements,
wallet descriptor — because those name flows, not storage kinds. `manual` has
no intake.

`PORTFOLIO_BUCKET_KINDS` follows `SOURCE_KINDS` plus `unknown`; the bucket
rename is a transport and fixture change, since no portfolio value is stored.

Shape 3's per-statement record — `fileName`, `period`, `rowCount`,
`unreadableCount`, a statement store and a payload member — is **#162's work and
is not built here**. This record defines no statement field and takes no Dexie
version for one.

### Identity never travels through a source kind

`makeLedgerEventId` takes a dedicated event-id-namespace type, not a
`SourceKind`. Its only value is `"strike-csv"` and it stays that value forever,
so a re-import of a stored statement computes the same event id
(`sha256("strike-csv:<transactionId>")` truncated to 32 hex, ADR-0014). A source
kind must never enter the id namespace: renaming a kind would otherwise rewrite
the identity of every stored event, and the type system is what prevents it —
passing a `SourceKind` where the namespace is expected does not compile.

### Legacy vocabulary is accepted at the boundary, never migrated eagerly

A `sources` row stored before this change may carry `strike-api` or
`strike-csv`; a `.zksats` v1 file written before it may carry the same strings.
Both are accepted and normalised to `strike` at the only two boundaries where
data enters the app:

- the source read projection (`apps/web/src/lib/db/source-repository.ts`);
- the backup payload parse (`apps/web/src/lib/backup/payload.ts`).

Any other unknown value is not coerced: the read rejects the row, so the
Sources screen shows its existing failure state, and the payload parse is a Zod
error, so restore reports the file as corrupt.

No eager migration runs, no Dexie version is taken, and no store, index or
field changes. The backup format stays v1: ADR-0020 versions a shape, not a
domain, and a pre-change file still restores. A future v2 reader must still
know that `strike-api` and `strike-csv` were once valid `Source.kind` values,
even though v2's own vocabulary is `strike`.

### Feed versus kind: key presence is a read of the key record

The places that used `kind === "strike-api"` as a proxy for "this source has a
key" — the backup export, the Settings Strike-key card and the remove dialog's
revoke line — read the key records instead. `StrikeKeyRepository` gains a read
returning the set of source ids that hold a stored key, implemented from the
store's keys and never its values; `readStrikeKey` remains the only value
access and is called only by the backup export.

Any `strike` account may hold an API key and/or statements. A strike account
with statements and no opted-in key shows no revoke line and contributes no key
to a backup.

### D2 — `sourceId` and `sourceLabel` are local-owned

ADR-0014 listed the fields a re-import owns. This record extends its lists:
`sourceId` and `sourceLabel` are local-owned. The first import's values win; a
re-import never reads them from the incoming event, and the pair moves
together, so `sourceId` and `sourceLabel` never describe different sources.
`mergeImportedEvent` is unchanged — its behaviour was already correct; this
makes it deliberate.

Identity is not account-scoped (R1). Importing a statement whose rows are
already held by another account therefore counts those rows as `duplicated` and writes
nothing: the event stays with the first account, and the second account may
exist holding no events. That is the safe answer — the alternative moves a
user's notes, pairings and basis between accounts — and it is a known silence,
not a defect.

### D3 — removal refuses while the source owns events

The remove dialog recomputes the count of events whose `sourceId` equals the
source's `id` when it opens, from the ledger port and never by label. A
positive count refuses the removal: the dialog names the count and says the
ledger keeps those entries together with the user's notes and pairings. It
offers no confirm action, because there is nothing safe to confirm.

A zero count removes the source and its stored Strike key, as before. The
revoke line is shown iff the source holds a stored key.

Nothing dangles: for data this code writes, no event with a non-null `sourceId`
resolves to a missing source, and a `.zksats` export/restore round trip cannot
carry one. The refusal has no escape hatch today, because no per-entry deletion
exists (R2). That gap is filed as its own issue rather than invented here; until
it lands, a user who wants to remove an account that owns entries cannot.

Legacy data is not repaired (R3): a store or file written before this change
may already hold a dangling `sourceId`, because the old removal rule produced
one. Repairing a user's rows is a data migration with its own decision.

### D4 — a label is unique at creation

Creating a source whose trimmed, case-insensitive label collides with an
existing source's trimmed, case-insensitive label is refused, across every
kind, with copy naming the existing account. Nothing durable is written. The
label is the only identifier a Strike statement supplies, so it must be unique.

The check is one creation-time comparison against the projected source list, so
a legacy row counts and is named. No auto-suffix and no extra column are added:
two accounts are told apart by their distinct labels, and the design gains no
discriminator field.

Restore is not creation. ADR-0021 makes restore replace the local stores and
write the file's labels as they stand, so it applies no uniqueness check and
renames no collision. The check is also single-tab: there is no store
uniqueness constraint, so two tabs creating the same label concurrently are not
prevented.

## Rejected alternatives

- **Shape 1, keep the kinds and make a CSV import find the account row.** It
  needs an account identity the row does not carry, so it invents a label match
  and stays correct only while labels are unique and never change. It also
  leaves one account with both feeds as two rows.
- **Shape 3, a stored statement record.** It needs a statement store, a Dexie
  version, a backup membership and format decision, and a per-statement field
  specification that does not exist yet. It is #162's work, deferred rather than
  half-built here.
- **`sourceId`/`sourceLabel` source-owned.** A re-import carrying another
  account's pair would move an event between accounts, taking its notes,
  pairings and basis with it.
- **Deleting a source's events with the source.** It destroys user notes, basis
  and pairings, and no confirmation can make that reversible.
- **An auto-suffix or an extra discriminator column for labels.** It makes the
  stored label differ from what the user typed and adds a field the design does
  not have, to solve a case an explicit refusal answers.

## Consequences

- Importing a statement into an existing account writes no Sources row and
  advances that account's `lastSyncedAt` and `updatedAt` (R4); a delivery writes
  only those two fields, so a legacy `kind` and an out-of-contract descriptor are
  preserved at rest.
- `lastSyncedAt` means "the last time data arrived", not creation (R5): `null`
  at creation, the statements submission's `now` after a completed import (even
  all-duplicate), the scan's completion time for a wallet, and never backwards.
- A duplicate-label refusal is copy, not an unhandled mutation error.
- `sourceLabel` remains a snapshot on each event (R6); there is no rename UI
  and no rewrite of history. Two sources that once shared a label remain
  indistinguishable on the events they left.
- Removing an account that owns no entries still works; removing one that does
  is refused until per-entry deletion exists. That gap is #169.
- `Source.lastError` stays free prose (a pre-existing gap for #30/#162).
- #162's per-statement record remains deferred (R7): no statement store, no
  per-file history and no "what this source holds" surface is added.
- No user data is repaired: duplicate accounts, legacy dangling ids and
  existing duplicate labels stay as they are.
- The removal of `strike-api` and `strike-csv` from `SOURCE_KINDS` changes the
  demo fixtures' source count from four rows to three; no demo event references
  the removed row.
- Removal spans the `sources` and `strike-keys` stores without a transaction
  (R8): at a zero count it forgets the key and then removes the source, so a
  failure between the two leaves the source present without its key — the
  current behaviour rather than a new cross-store operation.
- The statements delivery stamp and the event write are not one transaction
  (R15): a failure between them leaves the imported events with an unchanged
  `lastSyncedAt`. Nothing dangles, and a store-level transaction across
  `events` and `sources` would supersede ADR-0016/ADR-0021, not this record.
- Delete-all is already consistent (R9): `clearLocalData` clears the ledger,
  the sources and the stored keys through its registered clearers, so it
  creates no dangling id.
- "One entry per account" for a wallet that exports several account keys
  remains a pre-existing field-list unknown, unchanged by this record (R10).
- #166's removed-source marker acquires no new producer (R11): under D3 an
  account that owns entries cannot be removed, so the marker only describes
  legacy data.
- The portfolio bucket rename is a fixture and transport change (R12): no
  portfolio value is stored, so no data migration is involved.
- `Source` is not a discriminated union (R13). The glossary said it was; this
  change corrects the wording without changing the stored shape, which stays
  one object with a `kind` of `strike`, `wallet` or `manual`.
- #143 is answered, not closed by code (R14): the ownership assignment lives in
  this record and the glossary, and the merge already behaved as D2 requires,
  so the code change is the assertion, not a rewrite of
  `mergeImportedEvent`.
- The label check is single-tab (R16): it compares at creation time in one
  browser session, and no store constraint prevents two tabs from creating the
  same label concurrently.
- This ADR and its README row sit on a protected path: the engine stages the
  change and pauses for a maintainer to approve the diff before it is
  committed.
