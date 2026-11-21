# ADR-0055: Five evidence clauses are corrected by supersession

- Status: Accepted
- Date: 2026-11-16
- Issues: #376, #377, #378, #320
- Reads: ADR-0054 (the record whose evidence this one corrects in four places,
  and whose rule and nine sites' keys it leaves standing), ADR-0047 (the record
  whose §10 pointer sentence this one corrects, and whose backup
  reasoning reaches the notice repaired here), ADR-0020 §Payload membership (a
  wallet descriptor is a `.zksats` payload member written inside the ciphertext)
  and ADR-0021 (a restore writes it back), `docs/design/field-lists/sources.md`
  §Screen (the section ADR-0054's own `Reads:` line cites, under which the
  `status`, `lastSyncedAt` and `lastError` rows sit), ADR-0048 (the shape a
  corrective record follows: what stands, what it replaces, and the cases that
  hold each half), and `docs/design/field-lists/settings.md` §Trust statement
  (the copy that mirrors `README.md` and `CONTRIBUTING.md` §5.4)
- Supersedes: five clauses, quoted here because what this record corrects is
  evidence and one citation. Nothing in ADR-0054 or ADR-0047 is edited, and no
  rule either record states moves.

  1. ADR-0054 §"The stores behind the keys" (:75-78): "An opt-in key write
     invalidates `strikeKeys.all` alone: `saveStrikeKey` writes one row in the
     `strike-keys` store, and the submission wrote no source row and no event,
     so the ledger and the source rows are exactly as the cache holds them."
     Replaced by §Decision's "An opt-in's own write changes only
     `strike-keys`": the opt-in's own write changes only `strike-keys`, and an
     account the submission creates is a source row `useAddSource` already
     announced through its `sources.all` invalidation, because `resolveSource`
     routes a null account to `createAccount`.
  2. ADR-0054 §"The sites", row `:190` (:120): "the id set
     `listStrikeKeySourceIds` returns gained a row; the ledger and the source
     rows did not change". Its trailing clause is replaced by: the ledger did not
     change, and the source rows changed only by the account the submission
     created, which `useAddSource` announced.
  3. ADR-0054 §"The sites", row `:305` (:125): "`recordDelivery` stamped the
     row's `lastSyncedAt`, `status` and `lastError`". Replaced by §Decision's "A
     landed statement import stamps `lastSyncedAt`, and `status` is a scan's":
     `recordDelivery` writes `lastSyncedAt` and `updatedAt` only, and `status`
     and `lastError` come from `recordWalletScanOutcome`, which no statement
     import calls.
  4. ADR-0054 §"The stores behind the keys" (:66): "(`docs/design/field-lists/sources.md`
     §rows)". Replaced by §Screen — the section that record's own `Reads:` line
     already cites, where the three rows it names sit. §rows is not a heading in
     that document.
  5. ADR-0047 §10's closing pointer sentence (:105-108): "No statement
     in this record therefore claims the key never leaves the device; the
     intake's stored-key notice (`Sources.strikeKey.privacyStored`, "stored on
     this device and never leaves it") is the overstatement #318 corrects." Its
     second clause is replaced by §Decision's "Two notices, and neither covers
     the other": the reasoning reaches two notices,
     `Sources.strikeKey.privacyStored`, which stays #318's scope, and
     `Settings.trust.shared`, whose descriptor clause this change repairs, and
     neither covers the other. The first clause — "No statement in
     this record therefore claims the key never leaves the device" — stands
     unchanged and is not reached by this supersession.

## Context

Four findings (#376, #377, #378, #320) name sentences in two accepted records
whose evidence the tree no longer shows, and one (#325) names copy that repeats
the overstatement ADR-0047 §10 already falsifies. The behaviour both records
describe is not in doubt: what is wrong is a reason and one citation, and the
log is append-only (`docs/design/adr/README.md`), so each correction belongs in a
new record that names the sentence it replaces rather than in an edit of the
record that carried it.

- **ADR-0054's opt-in bullet claims two stores did not change.** An opt-in
  submission that carries no account does write a source row: `resolveSource`
  answers a null account with `createAccount`, which is `useAddSource`
  (`apps/web/src/hooks/use-source-intake.ts:144-156`), and that mutation's
  `onSuccess` invalidates `sources.all`
  (`apps/web/src/hooks/use-add-source.ts:9-16`). The row is the submission's and
  the invalidation is `useAddSource`'s, so ADR-0054's `:190` row invalidates the
  right key for a narrower reason than the one it gives.
- **ADR-0054's `:305` row names three columns for `recordDelivery`.**
  `recordDelivery` writes `lastSyncedAt` and `updatedAt`
  (`apps/web/src/lib/db/source-repository.ts:81-96`). `status` and `lastError`
  are `recordWalletScanOutcome`'s (`:98-130`), and no statement import calls it.
- **ADR-0054 cites a section that does not exist.** Its `:66` says
  `docs/design/field-lists/sources.md` §rows; the document's headings are
  §Screen, §Add-source dialog, §Wallet row and §Remove-source confirm, and the
  three quoted rows are at `:40`, `:42` and `:43` under §Screen — the section
  the record's `Reads:` line already names.
- **ADR-0047 §10 points at one notice where its reasoning reaches two.**
  `Sources.strikeKey.privacyStored` says a key "is stored on this device and
  never leaves it", which §10's backup paragraph falsifies; `Settings.trust.shared`
  says the wallet descriptor "is never transmitted at all", which the same
  paragraph falsifies for the descriptor, since the descriptor is a `.zksats`
  payload member written inside the ciphertext (ADR-0020 §Payload membership;
  `apps/web/src/lib/backup/assembly.ts:48-55`). #318's body scopes itself to the
  first notice, so the second had no owner; this change repairs it and this
  record names it.

## Decision

### ADR-0054's rule and its nine key assignments stand

The rule is ADR-0054's and is not narrowed here: **a query is invalidated exactly
when the store it reads differs from what the cache was last told** — because a
write the submission made survived, or because an earlier invalidation in the
same submission let the cache read a state the submission has since taken back.

The nine sites keep the key `apps/web/src/hooks/use-source-intake.ts` issues, as
ADR-0054's §"The sites" assigns them: `:190` `strikeKeys.all`; `:282`, `:302`
and `:371` `ledger.all`; `:257`, `:285`, `:305`, `:374` and `:381`
`sources.all`. Only the reasons given at `:190` and `:305` are corrected, and
the citation the three rows are read under. This record does not re-table the
sites, so it cannot drift from the table it leaves alone, and it narrows neither
ADR-0044 §Decision's instance nor ADR-0047 §4's "read by source id and never
through a list".

### An opt-in's own write changes only `strike-keys`

`saveStrikeKey` writes one row in the `strike-keys` store, and the write this
submission owns is that row: no event is written, and the only other store that
can move is `sources`, through an account the submission creates. An account it
creates is a source row `useAddSource` already announced through its own
`sources.all` invalidation (`apps/web/src/hooks/use-add-source.ts:9-16`), so the
`:190` site invalidates `strikeKeys.all` alone and the created row is not
unannounced. The difference matters at the refusal: a submission that creates an
account and then fails to store the key leaves that row stored, and the case at
`apps/web/src/hooks/use-source-intake.test.tsx:238` asserts exactly that.

### A landed statement import stamps `lastSyncedAt`, and `status` is a scan's

`recordDelivery` writes `lastSyncedAt` and `updatedAt`
(`apps/web/src/lib/db/source-repository.ts:81-96`). It writes no `status` and no
`lastError`; those columns are written by `recordWalletScanOutcome` (`:98-130`),
whose callers are the wallet scan and its runner
(`apps/web/src/lib/wallet-scan-run.ts:192`, `:213`). A statement import therefore
lands `lastSyncedAt` and its events, and the `:305` row's `sources.all` stands
for that stamp and those rows.

### The three rows are read under §Screen

`docs/design/field-lists/sources.md` §Screen carries the table a reader opens to
find the columns `sources.all` reaches: `:40` "Row: status badge", `:42` "Row:
last synced" and `:43` "Row: last error". §rows is a citation of no section in
that document and is replaced by §Screen.

### Two notices, and neither covers the other

ADR-0047 §10's reasoning — a credential that travels in an exported
backup cannot be described as never leaving the device — reaches two notices.
`Sources.strikeKey.privacyStored` is #318's and stays #318's: it speaks for the
stored exchange key, and this change does not touch that key, that field list or
its two test sites. `Settings.trust.shared` is repaired here (#325): its
descriptor clause now says the descriptor leaves the device only inside the
passphrase-encrypted `.zksats` file a person exports, and its key clause keeps the
claim #326 (`f9124d9`) put there. Neither notice is the other's scope, and this
record does not claim #318 covers `Settings.trust.shared`.

### What the copy may still say

`Settings.trust.shared` says the descriptor leaves the device only inside the
file a person exports, and that only individual addresses are ever queried. Both
clauses are true of the app: a person's own export is not the app transmitting,
which is the reading `README.md:13` ("never transmits a
descriptor anywhere. Only individual addresses are ever queried") and
`CONTRIBUTING.md` §5.4 ("The wallet descriptor is never transmitted at all")
already give. Neither standard sentence is amended by this change, and
`docs/design/field-lists/settings.md` §Trust statement's mirror requirement stays
satisfied because the copy the standard describes is about transmission and the
new clause is about what the exported file carries.

## Consequences

- **ADR-0054's opt-in evidence is held by three cases.** "invalidates the
  strike-key id set when an opt-in stores the key"
  (`apps/web/src/hooks/use-source-intake.test.tsx:580`) submits with `account:
  null`, so it reaches `resolveSource` → `createAccount` → `useAddSource`'s
  invalidation, and asserts `strikeKeys.all`. "reports a storage refusal when an
  opted-in key cannot be stored" (`:238`) makes the same null-account
  submission, fails the key write, and asserts the created row is still listed by
  label while `strikeKeys.all` is not invalidated. "adds a source and refreshes
  the list" (`apps/web/src/hooks/use-add-source.test.tsx:51`) is the
  invalidation a created account carries, which is why the created row is not
  unannounced. The claim the corrected bullet makes — the created account is a
  row `useAddSource` announced — is read from those three cases and the two paths
  above, and
  `rg -n 'createAccount|createOrRefuse|invalidateQueries' apps/web/src/hooks/use-source-intake.ts apps/web/src/hooks/use-add-source.ts`
  prints both halves: the routing at `:144` and `:155`, and the invalidation the
  created account carries at `use-add-source.ts:13`.
- **ADR-0054's `:305` evidence is a case, a path and a command.** "advances only
  `lastSyncedAt` and `updatedAt`, keeping the stored kind and descriptor"
  (`apps/web/src/lib/sources-store.test.ts:310`) fails if `recordDelivery` writes
  `status` or `lastError`; the write set is
  `apps/web/src/lib/db/source-repository.ts:81-96`, and
  `git grep -n recordWalletScanOutcome -- apps packages scripts` names every
  site — the repository, `apps/web/src/lib/db/index.ts`,
  `apps/web/src/lib/wallet-scan-run.ts` at `:192` and `:213`, and the two tests'
  own fakes. No statement import path is among them.
- **ADR-0054's §Screen citation is a path.** `rg -n '^## |^### '` over
  `docs/design/field-lists/sources.md` lists its headings, and §rows is not one;
  the three rows the record quotes are `:40`, `:42` and `:43` under §Screen.
- **ADR-0047 §10's corrected pointer is held by the copy's own case and by two
  paths.** "says the descriptor and the exchange key leave only in the exported
  backup"
  (`apps/web/src/app/(app)/settings/_components/settings-screen.test.tsx`)
  asserts what `Settings.trust.shared` says, so the notice this change repairs is
  a claim a test fails on. The two notices' separation is held by
  `apps/web/messages/en.json`'s `Settings.trust.shared` and
  `Sources.strikeKey.privacyStored` keys, which still say different things, and
  by `apps/web/src/lib/backup/assembly.ts:48-55`, which is where the descriptor
  enters the payload.
- **What no case holds, stated so this record claims none of it.** No test reads
  either ADR: the corrected §Screen citation and the division of scope between
  the two notices are held by a reader opening the paths above, and the record's
  own sentences are read, not executed. #318's scope is held by its issue body
  rather than by a test here.
- **The five superseded fragments are printed from a fresh checkout.**
  `sed -n '66p;75,78p;120p;125p' docs/design/adr/0054-*.md` prints the four
  fragments the `Supersedes:` line replaces, and
  `sed -n '98,109p' docs/design/adr/0047-*.md` prints §10 and the closing pointer
  sentence at its end, so a reader checks the quotations against the records'
  own bytes without opening a run.
- **No accepted record is edited, and nothing else moves.** ADR-0054 and ADR-0047
  keep their bytes (`git diff --numstat -- docs/design/adr/0054-*.md
  docs/design/adr/0047-*.md` prints nothing), the index gains one row, and no
  behaviour, store, schema version, `QUERY_KEYS` entry or backup member changes.
  `docs/design/schema-versions.md` is untouched (ADR-0019).
- **A fresh checkout carries the commands above.** `pnpm test:unit` runs the
  cases named here, and `bash scripts/factory-verify.sh` runs the project's
  gates over the tree this record lands in: `PASS lint`, `PASS typecheck`,
  `PASS unit`, `PASS integration`, and no `coverage-changed` line, because the
  change under package roots is test code and the gate judges source.
