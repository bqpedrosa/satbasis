# ADR-0133: The statement-lag cap is 24 and only a ledger mismatch makes a record dormant

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-28
- Issues: #784
- Reads: ADR-0109 (the candidate rule, the chosen fee allowance and the
  dormancy guards), ADR-0111 (plural, source-agnostic corrections and their
  restatement of the guards), ADR-0112 (the unexplained exclusion and its
  dormancy restatement), ADR-0114 (the measured fee allowance and its
  restatement of the guards), ADR-0116 (the `statementLagStale` warning and
  its statement-landed silence clause), ADR-0122 (the unexplained exclusion's
  acquisition anchor), ADR-0085 §§3–4 and §8 (the compared figure and the
  `sourceId`-keyed reconciliation record), `docs/design/field-lists/home.md`
  §Portfolio warnings, `packages/core/src/accounting/statement-lag.ts`,
  `packages/core/src/accounting/statement-lag.test.ts`,
  `apps/web/src/lib/portfolio-snapshot.ts`,
  `apps/web/src/lib/portfolio-snapshot.test.ts`,
  `apps/web/src/hooks/use-auto-refresh-strike-reconciliation.ts`,
  `apps/web/src/hooks/use-auto-refresh-strike-reconciliation.test.tsx`
- Supersedes: ADR-0109 Decision 4's statement-landed dormancy guard — "A
  correction applies nothing when a statement landed after the check it rests
  on, or when the record's stored ledger figure (`ledgerSats`, ADR-0085 §4) no
  longer matches the log's current figure for that source." — together with
  the clauses restating that guard in ADR-0111 §"What stands, by name"
  ("the dormancy guards (a statement landed after the check, or `ledgerSats`
  no longer matching the log, applies nothing...)"), ADR-0112 Decision 3
  ("dormant records ... stay silent" as applied to the statement-landed
  population), ADR-0114 §"What stands, by name" (its restatement of ADR-0109
  Decision 4's dormancy guards), ADR-0116 Decision 3 (the "no statement
  landed after `checkedAt`" condition and "a record dormant because a
  statement landed after `checkedAt` warns never, even when the ledger figure
  also moved; ... statement-landed dormancy stays silent under it"), and
  ADR-0122 §"What stands, by name" (its restatement of ADR-0109's "two
  dormancy guards"). The ledger-mismatch dormancy guard, the measured fee
  allowance (ADR-0114), and every other statement-lag rule stand by name
  below; no accepted record is edited.

## Context

ADR-0109 Decision 4 gave a statement-lag correction two dormancy causes: a
statement imported after the check's `checkedAt`, and the record's stored
`ledgerSats` no longer matching the log's current open-lot sats for the
source. The first cause was written for the interim before a statement lands,
when the statement's own pairing owns the movement. In practice it makes a
record silent on the strength of an import time alone, even when the ledger
still matches what the check recorded, so a correction or exclusion that
still describes the ledger's difference is suppressed by an unrelated event.

Separately, `matchStatementLag` enumerates subsets of every eligible
candidate lot. Its split-in-half enumeration is cheap for a handful of
candidates but grows exponentially with the candidate count; a reconciliation
difference with many same-period wallet receipts can stall the read for no
gain in explanatory power. The reading needs a stated bound on how many
candidates it will search.

## Decision

1. **The candidate cap is 24, inclusive.** `matchStatementLag` filters its
   candidate lots by the standing candidate rule and then, before computing
   the allowance or enumerating subsets, returns no match when there are more
   than 24 eligible candidates. Exactly 24 or fewer candidates still match
   exactly as before. With no match, the existing caller path already falls
   through to `statementLagUnexplained` with the uncounted difference as its
   `sats` and the ADR-0122 unchanged acquisition anchor, applying no explained
   correction and counting the source at its observed figure.
2. **A ledger mismatch is the only dormancy cause.** A correction or
   exclusion is dormant only when the log's current open-lot sats for the
   source differ from the record's stored `ledgerSats`. A statement imported
   after `checkedAt` no longer by itself makes a correction, exclusion,
   stale-check decision or Home warning dormant; the record still applies
   while the ledger still matches. `statementLagDormancyCause` returns
   `"ledgerMismatch"` or `null`, and the `statementLanded` cause and the
   `statementLandedAt` read-time input are removed.
3. **Home and the auto-refresh hook consume the ledger-only rule.**
   `derivePortfolioSnapshot` builds the dormancy input from `sourceId`,
   `checkedAt` and `ledgerSats` only, so an explained correction or
   unexplained exclusion with a matching ledger is surfaced even when a
   statement landed after `checkedAt`. A ledger mismatch still surfaces the
   `statementLagStale` warning (same id, `sats: null`, the record's
   `checkedAt`) regardless of any statement landing, and a fresh check
   replacing the record clears it. The auto-refresh hook drops the statements
   query and refreshes on a missing record, a record older than 24 hours, or
   ledger-mismatch dormancy only, never solely because a statement landed.
4. **The field list states the cap and the single cause.** The
   `statementLag` / `statementLagUnexplained` row names more than 24
   candidate lots (the cap) among the unmatched reasons and drops
   statement-landed dormancy from its silence clause. The `statementLagStale`
   row keeps the positive stored difference, the ledger-mismatch trigger, the
   null `sats`, the fresh-check clearing and the silence cases other than
   statement-landed dormancy.

## What stands, by name

- ADR-0109 Decisions 1–3 and 5 — the single virtual outflow in the shared
  walk, the candidate rule and period-end gate, the measured allowance and
  ambiguous-case refusal, and the assume-and-label limits — stand unchanged.
  Decision 4 stands for the ledger-mismatch guard only: a dormant record
  applies no correction or exclusion and recomputes no difference.
- ADR-0111's plurality, source-agnostic keying, overlap refusal and
  applied-candidates-only pending mark stand. Its restatement of the
  statement-landed guard gives way to Decision 2 above; its restatement of the
  ledger-mismatch guard stands.
- ADR-0112's unexplained exclusion, period-end gating, no-stacking rule,
  uncounted `sats` warning and counted breakdown row stand. Its silence for
  ledger-mismatch-dormant records stands as ADR-0116 states it; its
  statement-landed silence gives way to Decision 2 above.
- ADR-0114's measured fee allowance (`min(250_000, max(10_000, floor(1%)))`,
  struck inclusively and floored) and its keep verdict stand unchanged, as
  does every other clause of that record except its restatement of the
  statement-landed dormancy guard.
- ADR-0116's final-walk upper bound, counted-holdings total, and
  `statementLagStale` warning for a positive stored difference whose ledger
  no longer matches stand. Only its statement-landed condition and silence
  clause give way, so the stale warning now fires whenever the ledger
  mismatch holds, including when a statement also landed.
- ADR-0122's acquisition-time anchor for an unexplained exclusion, its
  point-in-time rule, and its unchanged headline and warning readings stand.
  Its restatement of the statement-lag dormancy guards gives way only for the
  statement-landed guard removed here.
- ADR-0085 §§3–4 and §8 stand: the compared figure, the `sourceId`-keyed
  record carrying `checkedAt` and `ledgerSats`, and a check writing its record
  and nothing else. No stored, parsed or transported shape changes; the
  removed `statementLandedAt` existed only on derived read-time inputs.

## Rejected alternatives

- **Keep statement-landed dormancy alongside the cap** — an import after the
  check would still suppress a correction whose ledger still matches, the
  behaviour this change removes. Refused: only a ledger mismatch makes the
  record describe a different ledger than the one it was checked against.
- **Cap candidates by a configurable or measured count** — no measurement
  sizes this bound; it exists to stop exponential subset enumeration.
  Refused: a fixed chosen cap of 24 states the bound plainly and keeps the
  reading deterministic, while the measured allowance remains ADR-0114's.
- **Return an exclusion automatically on exceeding the cap** — the existing
  caller path already produces `statementLagUnexplained` with the uncounted
  difference and ADR-0122's anchor. Refused: no second unexplained path is
  needed.

## Consequences

- **The cap and dormancy seam is held by**
  `packages/core/src/accounting/statement-lag.test.ts`'s "matches when
  exactly 24 candidate lots explain the difference and refuses 25 before
  enumerating subsets", "names ledger mismatch as the only dormancy cause",
  "applies nothing when the stored ledger figure no longer matches the log",
  "treats a dormant correction exactly as no correction" and "applies no
  unexplained exclusion when the record is dormant", beside the standing
  candidate, allowance, overlap, exclusion and matching cases in that file
  and its sibling accounting suites.
- **The web seam is held by**
  `apps/web/src/lib/portfolio-snapshot.test.ts`'s "applies the explained
  correction when a statement landed after the check and the ledger still
  matches", "falls to the unexplained exclusion when more than 24 candidates
  exceed the cap" and "warns the check is stale when the stored ledger figure
  no longer matches", and by
  `apps/web/src/hooks/use-auto-refresh-strike-reconciliation.test.tsx`'s
  "refreshes a dormant record inside 24h on a ledger mismatch but not a
  statement landing alone".
- **The specification is updated in**
  `docs/design/field-lists/home.md`: the `statementLag` /
  `statementLagUnexplained` row names the 24-candidate cap and no
  statement-landed dormancy, and the `statementLagStale` row states the
  ledger-mismatch trigger without the statement-landed silence.
- **No store, version, backup member, route or contract schema changes.**
  The cap is a code bound and the dormancy input is read-time only.
- **No accepted record is edited.** `git diff --stat` over
  `docs/design/adr/` names this record and its index row only; the records
  above stand as written, superseded in the clauses named in §Supersedes.

## Non-goals

- Changing the measured fee allowance or its inclusive, floored arithmetic —
  ADR-0114 confirms it; decided against by that record.
- Changing candidate eligibility, unique/two-subset matching, overlap refusal,
  unexplained-exclusion anchoring, no-stacking, warning copy or warning
  targets — those rules stand by name above.
- Recomputing a dormant difference or changing stored reconciliation or
  statement shapes — refused by ADR-0109 Decision 4 and ADR-0085.
- Updating the glossary or copy and message files — outside this ticket's
  scope.
