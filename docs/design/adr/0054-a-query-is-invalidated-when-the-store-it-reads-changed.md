# ADR-0054: A query is invalidated when the store it reads changed

- Status: Accepted
- Date: 2026-11-14
- Issues: #369
- Reads: ADR-0024 (a failed write did not happen for the user, so the stores a
  refusal leaves as it found them are the stores it wrote nothing to), ADR-0028
  (a write that leaves a source stored reports its own refusal, and what it left
  stored is what still has to reach a view), ADR-0044 §Decision (the one accepted
  record that already ties a derived view to an invalidation, in its own words:
  "The list is re-derived whenever the sources query changes — `use-wallet-scan`
  invalidates `QUERY_KEYS.sources.all` on settle — so a successful rescan clears
  the warning without a reload"), ADR-0047 §4 ("The value is read by source id and
  never through a list", so the `strikeKeys.all` entry this record invalidates
  carries no key value), ADR-0048 (the shape this record follows: a decision, then
  the cases that would fail if it were wrong, named by path and title), and
  `docs/design/field-lists/sources.md` §Screen (its rows are "Row: status badge"
  — `Source.status` — "Row: last synced" — `Source.lastSyncedAt` — and "Row:
  last error" — `Source.lastError`)
- Supersedes: none

## Context

`apps/web/src/hooks/use-source-intake.ts` issues nine query invalidations, and
no document under `docs/design/` says which key a write must invalidate or what
a refusal leaves alone. #213 recorded that as a gap in the design context it did
not close, and #370 landed the cases that assert the invalidations; the rule they
assert stayed unwritten. A later change that adds, moves or removes one therefore
has nothing to trace an expectation to and re-derives the rule from the hook,
which is the failure `CONTRIBUTING.md` §8.5 names: a test written against the
implementation can only confirm what the implementation already does.

The one statement the documentation held is ADR-0044 §Decision's: "The list is
re-derived whenever the sources query changes — `use-wallet-scan` invalidates
`QUERY_KEYS.sources.all` on settle — so a successful rescan clears the warning
without a reload". That is an instance with its own reason, and
`rg -S "invalidat" docs/` found nothing else. It stays true and this record does
not narrow it; it is the nearest case of the rule stated here.

The behaviour itself is decided: ADR-0024 fixes which store a failed write leaves
alone (for the user, the write did not happen), ADR-0028 fixes which store a
partial write leaves changed (the part that landed), ADR-0044 fixes what a
stored source's columns reach (the sources query), and ADR-0047 fixes that a
stored Strike key is reached by source id. What was missing was the sentence
joining them to the cache.

## Decision

**The rule.** A query is invalidated exactly when the store it reads differs from
what the cache was last told: because a write the submission made survived, or
because an earlier invalidation in the same submission let the cache read a state
the submission has since taken back. A submission that leaves every store as it
found it, and that no earlier invalidation announced, invalidates nothing more.

The rule is one sentence because the branch it is hardest to fit is the one that
writes and takes the write back. A write taken back inside the same submission is
a store the cache may already have read, when the write announced itself (as
`useAddSource` does); it is a store nothing read, when the write never announced
itself (as `beginWalletSource` does not). §"The sites" states which branch is
which, and no branch follows a rule the others do not.

**The stores behind the keys.** `QUERY_KEYS.ledger.all` (`["ledger"]`) is the
stored events: what Activity reads and what the Home breakdown is derived from.
`QUERY_KEYS.sources.all` (`["sources"]`) is the source rows — the table's `kind`,
`label`, `status`, `lastError` and `lastSyncedAt` columns
(`docs/design/field-lists/sources.md` §rows). `QUERY_KEYS.strikeKeys.all`
(`["strike-keys"]`) is the set of source ids that hold a stored Strike key, read
by `useStrikeKeySourceIds` through `listStrikeKeySourceIds`
(`apps/web/src/hooks/use-strike-key-source-ids.ts`); it is an id set, never a key
value, so invalidating it moves no credential and ADR-0047's read-by-id rule
stands unamended.

**A write that lands invalidates the key of every store it changed.**

- An opt-in key write invalidates `strikeKeys.all` alone: `saveStrikeKey` writes
  one row in the `strike-keys` store, and the submission wrote no source row and
  no event, so the ledger and the source rows are exactly as the cache holds
  them.
- A statement import that lands invalidates `ledger.all` and `sources.all`: the
  import writes the events of every file, `recordDelivery` stamps the source's
  `lastSyncedAt`, and the receipt pass writes the events its re-decision
  produces. Two stores changed, so two keys.
- A wallet scan that lands invalidates `ledger.all` and `sources.all` for the
  same two reasons in one submission: `beginWalletSource` writes the row,
  `runWalletScan` stamps its `status` and `lastSyncedAt` and stores the chain
  state and outputs, and the receipts it elects become events.

**A refusal invalidates what it left changed, and the boundary is resolution.**
The hook's refusals fall into three shapes, and the shape decides the keys:

- **It resolved no source and wrote nothing** — a duplicate label or a duplicate
  descriptor refused before any write, or a validation that stopped the
  submission before the store is reached. Neither key: no store changed, and no
  earlier invalidation in the submission announced one.
- **It resolved a source and stored no row** — a file that cannot be read, or a
  chosen file whose import fails with nothing landed. `sources.all` is kept.
  This is the rule's one conservatism and it is named rather than hidden: the
  branch does not distinguish a selected account (whose row is unchanged) from a
  created one (whose row `useAddSource` has already announced through its own
  invalidation, and which the refusal then discards). Resolution is the boundary,
  because resolution is where the first write to `sources` can happen — through
  `createAccount`, which is `useAddSource`, or through `beginWalletSource` — and
  a refusal past it cannot claim the cache still reads what it read before.
- **It left rows stored** — a statement whose first file landed and whose second
  failed, or whose delivery stamp failed with rows in the ledger; or a wallet
  whose scan ran and whose receipts could not be written. The key of every store
  written: `ledger.all` and `sources.all` for the statement, because the events
  landed and the source row was left stored and stamped; `sources.all` alone for
  the wallet, because the wallet row and its chain state were stored and stamped
  while the ledger is the store whose write failed (ADR-0028).

**The sites.** One row per `invalidateQueries` call in
`apps/web/src/hooks/use-source-intake.ts` — `rg -n 'invalidateQueries'
apps/web/src/hooks/use-source-intake.ts` prints the nine line numbers in the
table's first column — so every branch is checkable against the rule rather than
against its neighbour:

| Site | The submission's outcome | Key | Why that key is the store it changed |
| --- | --- | --- | --- |
| `:190` | an opt-in stores the Strike key | `strikeKeys.all` | the id set `listStrikeKeySourceIds` returns gained a row; the ledger and the source rows did not change |
| `:257` | `refuseNothingStored`: a statement refused with nothing stored, after a source was resolved | `sources.all` | the boundary above: the source it resolved is the row a later attempt writes, and the created one has already been announced and is now discarded |
| `:282` | the statement partly landed — a file failed, or the delivery stamp failed with rows stored | `ledger.all` | the files that landed wrote their events |
| `:285` | the same branch | `sources.all` | the created row was left stored, or the stamp landed before the failure |
| `:302` | the statement landed | `ledger.all` | every file's events and the receipt pass's events |
| `:305` | the statement landed | `sources.all` | `recordDelivery` stamped the row's `lastSyncedAt`, `status` and `lastError` |
| `:371` | the wallet scan landed | `ledger.all` | the receipts the scan elected are events |
| `:374` | the wallet scan landed | `sources.all` | the row's `status` and `lastSyncedAt` were stamped by the scan and its chain state stored |
| `:381` | the wallet scan ran and its receipts failed, or the scan failed with the wallet stamped | `sources.all` | the wallet row and its chain state are stored and stamped; the ledger is the store whose write failed |

**The refusal that invalidates nothing.** `use-source-intake.ts:363` returns a
storage refusal for a wallet whose scan answers `unavailable` — the descriptor
cannot be read, the chain state cannot be read, or the scan's outcome cannot be
stamped, which `wallet-scan-run.ts` answers at six returns — and it discards the
row it created before returning. This is the rule's null case, not its
exception: nothing the submission wrote survives, and no invalidation had
announced the wallet's row, because `beginWalletSource` writes it directly while
the statement's account goes through `useAddSource`. So the cache never read the
intermediate row, and there is nothing to refresh. `discardWalletIntake` removes
the chain state as well as the row, so no store is left differing from what the
cache holds.

**The test seam.** The seam is the client spied beside the submission:
`vi.spyOn(queryClient, "invalidateQueries")` taken from the `queryClient` the
hook's render returns, then an assertion on the call's `queryKey`. The assertion
names the key — `toHaveBeenCalledWith({ queryKey: QUERY_KEYS.ledger.all })`, and
`not.toHaveBeenCalledWith` for a key the case forbids — and never a call count,
because `useSourceIntake` composes `useAddSource`, which invalidates
`sources.all` on every account it creates
(`apps/web/src/hooks/use-add-source.ts`): a count assertion would pass for a
reason the case does not name, and a case with no account created would fail for
one. A case about ordering replaces the spy's implementation instead, reading
the store at the moment the invalidation is issued, because an invalidation must
follow the write it reports: a refetch at that moment has to read the rows the
submission just wrote.

## Consequences

- **The record adds no behaviour and no test.** The change is this record and one
  index row, and it carries no test line, so every case named below was in the
  tree before it: the cases #370 landed for #213, and this record says what their
  expectations follow from. No production line, test line, `QUERY_KEYS` entry,
  store or schema version moves, so ADR-0019's register and
  `docs/design/schema-versions.md` are untouched, and the hook's invalidation, its
  refusal copy and `QUERY_KEYS` are exactly what the tree held before this record.
- **The cases that hold it.** Eighteen cases in
  `apps/web/src/hooks/use-source-intake.test.tsx` spy
  `queryClient.invalidateQueries` — one spy each, all of them through the
  `expectInvalidated` and `expectNotInvalidated` helpers at `:122` and `:129` or
  the same `toHaveBeenCalledWith({ queryKey })` — and its `not` form — written
  inline. No case in the
  file calls `toHaveBeenCalledTimes`, so the seam the rule names is the seam the
  file holds. By the site each one asserts or forbids:
  - `:190`, `strikeKeys.all` — asserted by "invalidates the strike-key id set
    when an opt-in stores the key" (`:580`) and "adds a key to an existing
    account without adding a source" (`:528`); forbidden by "stores nothing when
    the user does not opt in" (`:598`) and "reports a storage refusal when an
    opted-in key cannot be stored" (`:238`).
  - `:257`, `sources.all` — "discards the account it created when the first write
    fails and frees its label" (`:278`), "leaves no account and accepts the same
    label when a file cannot be read" (`:300`), "asks the browser for nothing
    when a selected account's file cannot be read" (`:324`) and "discards the
    account it created when nothing landed and the delivery stamp failed"
    (`:425`).
  - `:282` and `:285`, `ledger.all` and `sources.all` — "keeps the first file and
    names the rest when the second of three fails" (`:376`) and "asks for
    persistence once after a partial import" (`:480`).
  - `:302` and `:305`, `ledger.all` and `sources.all` — "invalidates the ledger
    and sources when a statement import lands" (`:697`), "re-decides a scanned
    receipt when the imported statement brings its withdrawal" (`:847`) and
    "creates a coinbase account, imports into it and stamps the delivery"
    (`:1607`). "keeps the import and names the wallet whose receipts failed"
    (`:953`) takes the same branch and asserts `ledger.all` alone.
  - `:371` and `:374`, `ledger.all` and `sources.all` — "invalidates the ledger
    once the receipts land" (`:1501`).
  - `:381`, `sources.all` alone — "surfaces a failed receipt write without
    discarding the recorded wallet" (`:1526`), which asserts the sources key and
    forbids the ledger one, and "records a failure code and leaves no rows
    behind" (`:1353`), which takes the same site on a failed scan and forbids the
    ledger one.
  - The negatives that name the refusals' boundary — "refuses a duplicate label
    while a file cannot be read" (`:1056`) forbids `ledger.all` and `sources.all`
    together, on a submission that resolved no source.
- **The ordering claim is one case's.** "re-decides a scanned receipt when the
  imported statement brings its withdrawal" (`:847`) replaces the spy's
  implementation with a read of the stored events and asserts the receipt it
  names is already there when the invalidation is issued (`:918`). That is the
  rule's second half as a claim a test can fail: the invalidation follows the
  write, so the refetch it triggers reads rows the submission has written.
- **What no case asserts, stated so the record claims none of it.** The null case
  is unasserted: the case that reaches `use-source-intake.ts:363`, "discards the
  wallet when the outcome cannot be stamped" (`:1441`), does not spy the client
  at all, so neither the absence nor the presence of an invalidation there would
  fail a test. The `sources.all` at `:381` is asserted for a failed receipt write
  and not positively for a failed scan — "records a failure code and leaves no
  rows behind" forbids `ledger.all` only. Both are mutation survivors
  `CONTRIBUTING.md` §8.5 makes reported rather than blocking, and #369 puts the
  hook and its tests out of scope; a later change that asserts them adds them
  here, because this section is the list of what holds the rule and not every
  branch the hook carries.
- **What held before stands.** ADR-0044's sentence that `use-wallet-scan`
  invalidates `QUERY_KEYS.sources.all` on settle remains true and is not narrowed:
  it is this rule's instance on the scan that runs on settle, not through the
  intake. ADR-0047 §4's "The value is read by source id and never through a list"
  is untouched, because the `strikeKeys.all` entry is the id set and carries no key
  value. No accepted record is edited, and nothing here supersedes one.
- **The commands a fresh checkout carries.**
  `rg -n 'invalidateQueries' apps/web/src/hooks/use-source-intake.ts` prints the
  nine sites §"The sites" tabulates, and `rg -c invalidateQueries
  apps/web/src/hooks/use-source-intake.test.tsx` prints `18` — every occurrence in
  that file is a case's `spyOn(queryClient, "invalidateQueries")`, which is why the
  count is the number of cases that hold the rule. `rg -c toHaveBeenCalledTimes`
  over the same file prints nothing. `pnpm --filter @zk-sats/web test:unit` runs
  that file, and `bash scripts/factory-verify.sh` runs the project's gates over the
  tree this record lands in: `PASS lint`, `PASS typecheck`, `PASS unit`,
  `PASS integration`, and no `coverage-changed` line at all, because the change
  touches no source file under the package roots and a gate that judges no source
  prints none.
