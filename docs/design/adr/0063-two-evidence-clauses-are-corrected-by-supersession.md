# ADR-0063: Two evidence clauses are corrected by supersession

- Status: Accepted
- Date: 2026-11-20
- Issues: #423
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open), ADR-0055 (the shape a
  corrective record follows: what stands, what it replaces, and the cases that
  hold each half), ADR-0057 (the record whose dangling-link sentence this one
  supersedes), ADR-0062 (the tombstone that decides what a later wallet pass
  writes for a deleted entry), ADR-0059 (the record whose root-layout clause this
  one supersedes), `packages/core/src/chain-state/observe.ts` (the merge that
  reads the linked event id) and `apps/web/playwright/csp.spec.ts` (the case that
  holds the per-request claim the corrected clause keeps)
- Supersedes: two evidence clauses, quoted here because what this record corrects
  is evidence. Nothing in ADR-0057, ADR-0059 or ADR-0062 is edited, and no rule
  any of them states moves.

  1. ADR-0057 §"What a deletion leaves the other rows reading as" (:146-149):
     "A `utxos.linkedEventId` may name a removed row, which nothing reads
     (`findUtxosByLinkedEvent` has no caller in `apps/`), and the next wallet pass
     rewrites it." Its parenthetical and its last clause are displaced by
     §Decision's "No production path queries the field, and a dangling link is
     neither rewritten nor cleared": the query function has no production caller,
     the merge does carry a recorded link forward, and no wallet pass rewrites the
     link because ADR-0062's tombstone suppresses the receipt that would carry it.
  2. ADR-0059 §"What a route that reads the nonce gives up statically: nothing"
     (:99-100): "the root layout has always read request headers through
     `next-intl`'s `getLocale` and `next/headers`". Replaced by §Decision's "The
     `next/headers` read is ADR-0059's own change": the layout read `getLocale`
     from `next-intl/server` before that change and imported nothing from
     `next/headers`, which the change adds. The claim that every document is
     rendered per request stands, and the case beside the old clause holds it.

## Context

Two findings (#423) name sentences in two accepted records whose evidence the tree
does not show. Neither record's rule is in doubt: what is wrong is the evidence a
clause gives, and the log is append-only (`docs/design/adr/README.md`), so each
correction belongs in a record that quotes the sentence it displaces rather than
in an edit of the record that carried it.

- **ADR-0057 says a dangling link is unread and rewritten.** Both the
  parenthetical — "`findUtxosByLinkedEvent` has no caller in `apps/`" — and the
  clause after it are false at this change's base. The function is declared on
  the chain-state port, implemented and re-exported in `apps/web`, and called by
  its own cases; and the value it would return is read in production, because
  `observeUtxo` carries a stored `linkedEventId` forward when the incoming row
  omits one. The pass that carries it forward writes no receipt for an entry a
  tombstone holds (ADR-0062), so nothing rewrites the link either.
- **ADR-0059 dates its own read to the past.** The sentence grounds a dynamic
  render on "has always" reading `next/headers`, but the `next/headers` import in
  `apps/web/src/app/layout.tsx` is the change ADR-0059 records: the layout at
  `ba68ce0^` imported `getLocale` and `getTranslations` from `next-intl/server`
  and nothing from `next/headers`. The condition the sentence cites as
  pre-existing is the one the change creates, which is what the log's evidence
  rule refuses.

## Decision

### No production path queries the field, and a dangling link is neither rewritten nor cleared

`findUtxosByLinkedEvent` is a port member at
`packages/core/src/chain-state/repository.ts:10`, implemented at
`apps/web/src/lib/db/chain-state-repository.ts:105`, and re-exported from
`apps/web/src/lib/db/chain-state-repository.ts:132` and
`apps/web/src/lib/db/index.ts:5`. `rg -n 'findUtxosByLinkedEvent' apps packages`
finds nothing else outside one test file, where every occurrence is a case or its
scaffolding: the import at
`apps/web/src/lib/db/chain-state-repository.test.ts:17`, the `describe` at
`apps/web/src/lib/db/chain-state-repository.test.ts:379`, the calls at
`apps/web/src/lib/db/chain-state-repository.test.ts:390`,
`apps/web/src/lib/db/chain-state-repository.test.ts:398` and
`apps/web/src/lib/db/chain-state-repository.test.ts:408`, and one call through the
port object at `apps/web/src/lib/db/chain-state-repository.test.ts:534`. No hook,
component, route or scan calls it, which is what the superseded parenthetical was
reaching for and overstated.

The stored value is read, so "nothing reads" is not the replacement either:
`observeUtxo` carries a recorded `linkedEventId` forward when the incoming row
omits one (`packages/core/src/chain-state/observe.ts:25`), reached from the wallet
scan at `apps/web/src/lib/chain/wallet-scan.ts:515` and from the repository's own
write at `apps/web/src/lib/db/chain-state-repository.ts:80`, and the case at
`apps/web/src/lib/db/chain-state-repository.test.ts:279`, "keeps a recorded
linkedEventId when the write carries null", holds the carry-forward. What
this record states is the narrower fact a reader can check: no production path
queries the field by event id, and no surface renders the link. ADR-0062's
conclusion stands unchanged — nothing clears the link — and this record does not
read ADR-0062's "because nothing reads it" (:252-253) as a claim about a merge
that copies a stored value forward.

The sentence's last clause is false for a reason ADR-0062 decided: a receipt whose
id a tombstone holds is not re-decided.
`apps/web/src/lib/db/wallet-receipts.ts:68-76` reads the tombstones and hands
their ids to the core producer as `deletedEventIds`, and
`apps/web/src/lib/db/wallet-receipts.test.ts` "C6 — writes no receipt whose id a
tombstone holds when the wallet pass runs again" (`:989`) holds that a later pass
writes no receipt for the deleted entry. The wallet pass therefore carries the
stored value forward and resolves nothing: the link is neither rewritten to
another row nor cleared, which is ADR-0062 §"What a producer does with it, and
what it does not" (:85-109) and its clearing non-goal (:267).

### The `next/headers` read is ADR-0059's own change

`git show ba68ce0^:apps/web/src/app/layout.tsx` prints a layout that imports
`getLocale` and `getTranslations` from `next-intl/server` and nothing from
`next/headers`; at `HEAD` the same file imports `headers` from `next/headers`
beside them. The locale read is older than the record; the request-header read
that makes every document dynamic is the record's own change, and dating it is
the whole correction.

The half the clause keeps is true and is held by a case: every document is
rendered per request. `apps/web/playwright/csp.spec.ts` "answers ${path} with one
policy naming its scripts' nonce" (`:53`) covers the three document paths `/`,
`/mock` and `/no-such-path` (`:3`) and asserts exactly one policy whose nonce
names the scripts the document rendered; "renders each document request with a
fresh nonce" (`:70`) asserts a second request to `/` carries a different nonce. A
document served from a prerender could carry neither.

## Consequences

- **The superseded fragments are printed from a fresh checkout.**
  `sed -n '146,149p' docs/design/adr/0057-*.md` prints the first quoted sentence
  with the parenthetical and the rewriting clause, and
  `sed -n '99,100p' docs/design/adr/0059-*.md` prints the second, so a reader
  checks both quotations against the records' own bytes without opening a run.
- **The first correction is held by two cases and one command.**
  "keeps a recorded linkedEventId when the write carries null"
  (`apps/web/src/lib/db/chain-state-repository.test.ts:279`) holds the merge that
  carries a recorded value forward;
  "C6 — writes no receipt whose id a tombstone holds when the wallet pass runs
  again" (`apps/web/src/lib/db/wallet-receipts.test.ts:989`) holds the suppression
  that leaves the link in place; and
  `rg -n 'findUtxosByLinkedEvent' apps packages` prints the port member at
  `packages/core/src/chain-state/repository.ts:10`, the implementation at
  `apps/web/src/lib/db/chain-state-repository.ts:105`, both re-exports at
  `apps/web/src/lib/db/chain-state-repository.ts:132` and
  `apps/web/src/lib/db/index.ts:5`, and six lines of
  `apps/web/src/lib/db/chain-state-repository.test.ts` — its import at line 17,
  its `describe` at line 379, and the four calls at lines 390, 398, 408 and 534.
- **The second correction is held by a commit and two cases.** `git show
  ba68ce0^:apps/web/src/app/layout.tsx` and the same path at `HEAD` differ by the
  `next/headers` import, which dates the read; `apps/web/playwright/csp.spec.ts`
  at `:53` and `:70` asserts one nonce-bearing policy per document path and a
  fresh nonce on a second request, which is the per-request render the corrected
  clause keeps.
- **No accepted record is edited, and nothing else moves.** `git diff --numstat --
  docs/design/adr/0057-*.md docs/design/adr/0059-*.md docs/design/adr/0062-*.md`
  prints nothing, the index gains one row, and no behaviour, store, schema
  version, route, copy or backup member changes: nothing here writes a row, so
  `docs/design/schema-versions.md` is untouched (ADR-0019).
- **What no case holds, stated so this record claims none of it.** No test reads
  either ADR: both corrections are held by the paths and case titles above and by
  a reader opening them, and this record's own sentences are read, not executed.
- **A fresh checkout carries the commands above.** `pnpm test:unit` runs the two
  cases named here, and `bash scripts/factory-verify.sh` runs the project's gates
  over the tree this record lands in — `PASS lint`, `PASS typecheck`, `PASS unit`,
  `PASS integration` — and prints no `coverage-changed` line, because the change
  judges no source under the package roots.

## Non-goals

- **Editing ADR-0057, ADR-0059 or ADR-0062, or renumbering the index.** The log
  is append-only; the correction is this record.
- **ADR-0062's phrase "because nothing reads it" (:252-253) and its clearing
  non-goal.** #423 scopes itself to what its observation names, and ADR-0062's
  conclusion — nothing clears the link — stands under this record's narrower
  claim, so neither sentence needs a supersession.
- **ADR-0057 §Consequences' "The limit is a stated property, not folklore" bullet
  (`:222-226`).** It still says "A re-import writes a deleted imported event back"
  and that a wallet pass "re-creates a deleted receipt" and "a deleted spend
  outflow", ending "#421 changes it"; ADR-0062 §Consequences already replaces both
  cases. No finding names it, so this record does not reach it.
- **The criterion quoting ADR-0057 §Consequences' "No case holds the moved row's
  own reading".** That sentence is absent from the tree: `e617720` replaced it,
  and the bullet at `:227-241` now cites the three case groups the finding said
  were uncited. There is nothing left to supersede.
- **Retuning the stage budgets #423's out-of-scope names.** This record makes a
  cost legible; it changes no budget.
