# ADR-0137: The auto-refresh hook reads the statement set to detect a retry trigger

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-28
- Issues: #786
- Reads: ADR-0133 Decision 3 (the need predicate and the clause superseded
  here), ADR-0116 Decision 3 (the `statementLagStale` warning and its clearing
  when a fresh check replaces the record), ADR-0109 Decision 4 (the dormancy
  rule ADR-0133 narrowed to a ledger mismatch), ADR-0085 §§3–4 and §8 (the
  `sourceId`-keyed reconciliation record, its `checkedAt` and `ledgerSats`,
  and a check writing that record alone), ADR-0075 (the stored
  `StatementRecord` set), ADR-0047 (the persisted/session key contract and
  source-id presence seam),
  `docs/design/field-lists/home.md` §Portfolio warnings,
  `docs/design/field-lists/sources.md` §§Strike API key, Statements,
  Reconciliation,
  `apps/web/src/hooks/use-auto-refresh-strike-reconciliation.ts`,
  `apps/web/src/hooks/use-auto-refresh-strike-reconciliation.test.tsx`,
  `apps/web/playwright/strike-reconcile.spec.ts`
- Supersedes: ADR-0133 Decision 3's clause that the auto-refresh hook drops
  the statements query and refreshes on a missing record, a record older than
  24 hours, or ledger-mismatch dormancy only, "never solely because a
  statement landed". The need predicate itself stands unchanged; no other
  clause of ADR-0133 or of any other record is superseded, and no accepted
  record is edited.

## Context

ADR-0133 Decision 3 made the Home auto-refresh hook attempt each source at
most once per browser session. That leaf kept a failure from looping, but it
also meant a source whose reconciliation check failed stayed stale for the rest
of the session even after a new statement landed for that source. The statement
landing writes a new stored `StatementRecord` through the normal statement
intake and invalidates `QUERY_KEYS.statements.all`, but the hook had dropped its
statements query and never observed the change.

The need predicate is still the right gate: a stored Strike key exists and the
record is missing, older than 24 hours, or dormant because its stored
`ledgerSats` no longer matches the log. The gap is only that a source already
attempted under that predicate has no second chance when its statement set
changes. Reading the statement set as a retry trigger closes that gap without
turning a statement landing into a refresh on its own, and without persisting
anything new.

## Decision

1. **The hook reads the stored statement set per source.** The auto-refresh
   hook subscribes to `QUERY_KEYS.statements.all` (`listStatements`) beside its
   existing stored-key, sources, events, groups and reconciliations inputs, and
   makes no decision while any input is pending or failed to load. A source's
   statement set is only the stored `StatementRecord`s whose `sourceId` matches
   that source (ADR-0075), ordered by `fileName` and covering the stored fields
   `fileName`, `format`, `importedAt`, `period` and `unrecognisedRows`.
2. **A changed set permits one new attempt while the need predicate holds.**
   The hook remembers, per source in module session state, the statement-set
   signature used at its last automatic attempt. A source is attempted when
   ADR-0133's unchanged need predicate holds and its current signature differs
   from the remembered one; the signature is remembered before the attempt
   starts. An unchanged statement set after a failed attempt therefore yields no
   second call on rerender, refetch or remount, another source's statement
   import does not change this source's signature, and a fresh or non-dormant
   record still short-circuits after any statement change. The retry memory is
   in-memory session state, reset with the existing session reset and reload;
   it is never persisted.
3. **A statement landing alone still never refreshes a fresh matching
   record.** Adding or replacing a statement record only changes retry
   eligibility where the need predicate already holds. A source with a stored
   key and a fresh, ledger-matching record makes no call because a statement
   landed, and a source with no stored key is never called.
4. **No stored, parsed, transported or backup shape changes.** A check still
   writes only the existing `sourceId`-keyed reconciliation record, replacing it
   and clearing the derived `statementLagStale` warning (ADR-0116 Decision 3;
   ADR-0085 §8). A failed check leaves the stored record's `checkedAt` and
   `ledgerSats` and its warning intact. Key presence still uses the existing
   source-id seam; no key value is read, cached, logged or passed at the call
   site, and manual reconciliation check states are unchanged.

## What stands, by name

- ADR-0133 Decisions 1–2 and 4 stand, and Decision 3's need predicate
  (missing record, older than 24 hours, ledger-mismatch dormancy) stands
  unchanged. Only the clause that the hook drops the statements query and
  refreshes on those conditions only gives way to Decision 1 above.
- ADR-0116 Decision 3 and `docs/design/field-lists/home.md` §Portfolio
  warnings stand: `statementLagStale` fires for a positive stored difference
  whose ledger no longer matches, carries null `sats`, and clears when a fresh
  check replaces the record.
- ADR-0109 Decision 4's ledger-mismatch dormancy rule stands as ADR-0133
  amended it: a dormant record applies nothing and no difference is recomputed
  from current lots.
- ADR-0085 §§3–4 and §8 stand: the `sourceId`-keyed record carries `checkedAt`
  and `ledgerSats`, and a check writes that record and nothing else. ADR-0075's
  carried `StatementRecord` shape and ADR-0047's key contract stand unchanged.
- No accepted record is edited; `git diff --stat` over `docs/design/adr/` names
  this record and its index row only.

## Rejected alternatives

- **Persist the retry signature or add a store/backup member** — refused by
  #786 AC 5, ADR-0075 (the statement record set is carried unchanged) and
  ADR-0085 §§3–4 and §8 (the check writes only its record). The trigger is a
  same-session retry aid, so module session state is enough and a reload
  starts clean.
- **Retry on every statement landing regardless of the need predicate** —
  refused by ADR-0133 Decision 3 and #786 AC 3: a fresh, ledger-matching record
  must still make no automatic call, and the need predicate stays the gate.
- **Key the retry on the whole statements table rather than per source** —
  refused by #786 AC 3 and ADR-0075's per-source records: another source's
  import must not unlock an attempt for a source whose own set is unchanged.
- **Raise or lower the 24-hour cap or change dormancy** — out of scope;
  ADR-0133 Decision 2 and Decision 3 set them and this record keeps them.

## Consequences

- **The hook seam is held by**
  `apps/web/src/hooks/use-auto-refresh-strike-reconciliation.test.tsx`'s
  "retries once when a source's statement set changes and does not loop on an
  unchanged set", "does not retry after another source's statement changes but
  does after its own", "replaces the record and clears the stale warning after
  a statement change succeeds", "keeps the stored record and stale warning when
  a retry after a statement change is refused" and "makes no second call after
  a statement change while the record stays fresh", beside its pending/error
  input cases for `QUERY_KEYS.statements.all` and the existing need-predicate,
  refusal, record-write and store-count cases.
- **The browser flow is held by**
  `apps/web/playwright/strike-reconcile.spec.ts`'s "re-runs the automatic check
  after a statement import and clears the stale warning" and "keeps the stale
  record and stale warning when the automatic check after a statement import is
  refused", both navigating Home→Sources→import→Home within one document so
  the module session state survives.
- **No store, version, backup member, route or contract schema changes.** The
  hook reads the existing statement records and writes the existing
  reconciliation record; the attempt memory stays in module session state.

## Non-goals

- Changing the need predicate, the 24-hour cap or the ledger-mismatch dormancy
  rule — decided against by ADR-0133 Decisions 2–3 and restated above.
- Persisting the retry signature or changing Dexie schema versions, stores,
  backup payload members or query-key shapes — refused by ADR-0075, ADR-0085
  §8 and #786 AC 5.
- Changing manual reconciliation check states, the source-id key-presence
  seam, or reading, caching or logging a key value — refused by ADR-0085
  §§5–8 and ADR-0047.
