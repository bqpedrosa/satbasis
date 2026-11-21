# ADR-0060: A refused Strike key write undoes the account it created

- Status: Accepted
- Date: 2026-11-19
- Issues: #317
- Reads: ADR-0028 (a write that leaves a source stored reports its own refusal,
  and the shared message is for a change that wrote nothing), ADR-0023 (a source
  is the account; D3 refuses removing one that owns events), ADR-0024 (the shared
  message and the once-only persistence request), ADR-0054 (a query is
  invalidated when the store it reads changed, and a refusal that resolved a
  source keeps `sources.all`), ADR-0047 (§11: the write's order is the account
  first, the key second), ADR-0019 and `docs/design/schema-versions.md` (the
  store's version is append-only), and `docs/design/field-lists/sources.md`
  §Strike CSV export (the statements control's version of this refusal, shipped
  by #236)
- Supersedes: ADR-0047 §11's "a refused key write leaves the account stored
  without a key" — as scoped to an account the submission created — and
  ADR-0047 §Consequences' "#317 and #318 remain open and are named here", the
  #317 clause only, which this record closes; #318 stays open. Also supersedes
  ADR-0054's count of the hook's invalidations and of the cases that spy them:
  §Context's "issues nine query invalidations", §"The sites"' claim that the
  command "prints the nine line numbers in the table's first column",
  §Consequences' "Eighteen cases in
  `apps/web/src/hooks/use-source-intake.test.tsx` spy
  `queryClient.invalidateQueries`", and its sentence that `rg -c
  invalidateQueries apps/web/src/hooks/use-source-intake.test.tsx` "prints
  `18`" — all scoped, as this record is, to the one refusal site this change
  adds and the cases that assert it: the key refusal adds one
  `invalidateQueries({ queryKey: QUERY_KEYS.sources.all })` call at
  `apps/web/src/hooks/use-source-intake.ts:204` — a line this change's diff adds
  inside the key write's `catch` — and three cases that spy the client, so none
  of those counts names this tree and this record repeats none of them. Also
  supersedes ADR-0054 §Consequences' "The cases that hold it" paragraph where
  it cites "the `expectInvalidated` and `expectNotInvalidated` helpers at `:122`
  and `:129`", and its `:190` sub-bullet where the forbidding case is "reports
  a storage refusal when an opted-in key cannot be stored" (`:238`): this change
  renames that case to "discards the account it created when the key cannot be
  stored and frees its label" and every later line of that test file moves, so
  those citations give way to the case titles this record's §Consequences names
  and the replacement repeats no line number of that file. ADR-0054's rule, its
  table's one-row-per-call shape and every key it assigns stand, and no accepted
  record is edited.

## Context

ADR-0047 §11 fixes the key intake's write order: the account row is resolved —
and for a new account written — before the key is saved. When the key write then
fails, ADR-0028 decides the message by what survived: the shared
`Errors.storageWrite` ("nothing was saved") only when nothing was written, and
the control's own message when the change is partly stored and a retry cannot
fix it.

The key control applied the shared message to both outcomes. For a submission
that created the account, the row was stored and the copy said nothing was
saved, so the statement was false, the label stayed taken, and a second
submission was refused as `duplicateLabel` — the state ADR-0024 exists to keep
the app from misstating. For a submission into an account that already existed,
the same shared message was also the wrong shape: the account was deliberately
kept, and the user was told the whole change had failed rather than that the key
alone was missing.

The statements control already answers the first outcome.
`docs/design/field-lists/sources.md` §Strike CSV export states it: "A chosen
file is read inside the window that can undo the account this submission
created, so a read that fails leaves no Sources row, keeps the shared
`Errors.storageWrite` message and frees the same label for the next attempt"
(#236). It shipped without a record of its own; this record states the decision
behind it and applies it to the key control, which is where ADR-0047 §11 names
the gap.

## Decision

**A Strike-key submission that fails to write the key reports what actually
survived.**

- **An account this submission created is removed again.** The removal runs
  inside the submission, before the refusal is answered, and only on the row the
  submission created: that row was written by `useAddSource` with
  `lastSyncedAt: null`, owns no event and holds no key, so nothing else is lost
  with it. The shared `Errors.storageWrite` message is then true, the label is
  free, and a second submission of the same label creates the account instead of
  being refused.
- **An account that was already stored is kept untouched**, whatever it owns —
  an event whose `sourceId` is that account, a delivery stamp, or a stored key.
  ADR-0023 D3 refuses removing such a row, and this path never tries: the
  control reports its own refusal instead.
- **The control's own refusal** is one `next-intl` message,
  `Sources.strikeKey.notStored`, carrying the account's `label` and saying the
  key was not stored. It is shown for an account that already existed, and for a
  created account whose own removal fails, where the row survives and the shared
  message would again be false. Its recovery is a second submission: the form
  keeps the typed key, and no retry control is added.
- **Only a row this submission created may be removed**, and the boundary is
  that origin rather than an ownership query. A stored account is never
  discarded, and nothing reads the ledger, the key store or the stamp to decide
  it.
- **The keys are ADR-0054's.** Both refusals keep `sources.all`, because both
  resolved a source and the created row was announced by `useAddSource` before
  the refusal took it back. Neither moves `strikeKeys.all` (the key write failed,
  so the id set did not change) nor `ledger.all` (no event was written). A
  refusal that resolved no source — a rejected key, a duplicate label, a failed
  account write — invalidates nothing.
- **No schema version, backup member, route or stored shape changes.**
  `apps/web/src/lib/db/client.ts` and `docs/design/schema-versions.md` are
  untouched, and the once-only persistence request is still the account
  write's: `apps/web/src/hooks/use-add-source.ts` calls `noteStorageWrite` when
  `useAddSource` succeeds, that file is untouched by this change, and the
  refusal branch this change adds calls it nowhere.

This is ADR-0028's outcome distinction applied, not a second rule: the refusal
says which of the change's parts exist. Where ADR-0028's default would keep a
partly stored change and report its own refusal, this control instead makes
"nothing was written" true by taking the row back — the decision #236's control
already carries, now stated once for both.

## Consequences

- **The hook carries the branch.** `apps/web/src/hooks/use-source-intake.ts`:
  `submitStrikeKey` remembers whether it created the account, discards that row
  when the key write fails, refreshes `sources.all` at `:204`, and answers
  `{ok: false, reason: "storage"}` or `{ok: false, reason: "keyNotStored",
  source}`. `StrikeKeySubmission` gains the `keyNotStored` member, and the
  discard it shares with the statements path is one boolean-returning helper.
- **The control renders it.** `strike-key-form.tsx` in
  `apps/web/src/app/(app)/sources/_components/` keeps the label of the account
  it could not key in `strike-key-not-stored`, rendered through the existing
  `Alert` primitive in the place `StorageWriteError` holds for the shared
  message, and the message is `Sources.strikeKey.notStored` in
  `apps/web/messages/en.json`. The key input keeps its value, which is what the
  copy's recovery relies on, and the key is never rendered, logged or cached
  (ADR-0047 §5, §6).
- **The field list states the screen.**
  `docs/design/field-lists/sources.md` §Strike API key carries the refusal's row
  and the paragraph naming both branches; this record states the rule behind it.
- **The cases that hold it**, in
  `apps/web/src/hooks/use-source-intake.test.tsx`: "discards the account it
  created when the key cannot be stored and frees its label" (the shared refusal,
  no row, no key, and the same label accepted on a second submission), "moves
  neither the key set nor the ledger when a created account's key write fails",
  "names the account and says the key was not stored when an existing account's
  key write fails" (the row unchanged field by field, `sources.all` kept,
  `strikeKeys.all` and `ledger.all` not), "never discards a stored account
  whatever it owns" (an event, a delivery stamp and a stored key, each kept),
  "reports its own refusal when the account it created cannot be removed" (the
  row survives, the answer is the own refusal, and the label is still refused as
  a duplicate), and "invalidates no key when no source was resolved". In
  `apps/web/src/app/(app)/sources/_components/strike-key-form.test.tsx`:
  "keeps the shared message when a new account's key cannot be stored" and
  "shows the key-was-not-stored refusal naming the existing account", beside the
  existing "surfaces a storage failure at the submit control", which holds the
  shared half for a failure that stored nothing.
- **The commands a fresh checkout carries.**
  `rg -n 'invalidateQueries' apps/web/src/hooks/use-source-intake.ts` lists every
  site, the new `sources.all` refusal at `:204` among them, and
  `pnpm --filter @zk-sats/web test:unit` runs the cases above. The repository's
  `pnpm verify` runs lint, typecheck and the unit suite, and the run's own last
  gate is `scripts/factory-verify.sh`'s changed-lines coverage pass over
  `apps/web/src`; every branch this record adds is one of the cases named above.
- **What this takes back from ADR-0028's default is named**: a created account
  whose key write failed is *partly stored* by ADR-0028's reading, and the
  default there is to keep it and report the control's own refusal. This record
  departs for the created row only, so that the shared message is true rather
  than shown beside a stored row; an account that was already stored takes the
  default unchanged.
- **No version is taken and no stored shape moves.** The `strike-keys` store
  stays at version 3 (ADR-0019, ADR-0047 §12), the `.zksats` payload's
  membership stays ADR-0020's, and the sources schema is untouched.
- **The persistence request is neither added nor removed.**
  `apps/web/src/hooks/use-add-source.ts` makes it on the account write —
  `noteStorageWrite` in `useAddSource`'s `onSuccess` — so the row this
  submission created or reused is already covered before the key is attempted;
  this change does not touch that file, and its refusal branch calls
  `noteStorageWrite` nowhere. The key failure therefore neither asks again nor
  withholds the request (ADR-0024).
