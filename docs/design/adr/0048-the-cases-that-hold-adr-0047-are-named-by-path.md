# ADR-0048: The cases that hold ADR-0047 are named by path

- Status: Accepted
- Date: 2026-11-06
- Issues: #319
- Reads: ADR-0047 (the record this one corrects), ADR-0043 (the
  surgical-supersession shape this record follows), ADR-0019 and ADR-0041 (the
  accepted records that already cite a test file by path, so naming evidence this
  way is established practice)
- Supersedes: ADR-0047 §Consequences' sentence "The cases that would fail if a
  claim above were wrong are named in #150's criteria; the tree's existing tests
  already hold them." Its pointer clause is replaced by the twelve paths in
  §Decision, each named with the numbered condition its cases would falsify. The
  closing clause's "them" reaches those numbered conditions' behaviour and not the
  exposure statements ADR-0047 §2 says it does not guarantee, which no test can
  hold and which §Consequences below names as risks. Everything else in ADR-0047
  stands, and ADR-0047 is not edited.

## Context

ADR-0047 §Consequences tells a reader where to find the cases that would fail if
its conditions were wrong. It points at the criteria of the issue that produced it,
and those criteria live under `.factory/`, which `.gitignore` excludes at lines
49-50. The pointer therefore resolved only on the machine that held the run
directory. In a fresh `git clone` it resolved to nothing: the claim was true and
uncheckable at the same time, which is a defect in the record rather than in the
behaviour it describes.

The behaviour is not in doubt. The tree tracks the cases, and each numbered
condition of ADR-0047 §Decision already has at least one of them. What the record
lacked was the map from a condition to the file that holds it. ADR-0019 and
ADR-0041 already name a test file by path from inside an accepted record, so this
record follows an established shape and introduces no convention.

A person agreed on 2026-11-06 that the sentence earns a correcting record rather
than an exception. The log is append-only, so ADR-0047 keeps its text and this
record carries the correction; the register's row for this record names the
sentence it supersedes, and that row is what makes the correction followable from
the index.

## Decision

The cases that hold ADR-0047 are the twelve tracked files below. Each is named
with the numbered §Decision condition its cases would falsify, so a reader can
start from a condition rather than from a filename. Every path is
repository-relative, tracked by git, and outside every exclusion in `.gitignore`,
so a fresh clone opens each one.

The conditions mapped here are the numbered behavioural conditions of ADR-0047
§Decision. They are not its §2 exposure statements, which no test holds; the
§Consequences below names those as risks so this list is not read as evidence for
them.

- `apps/web/src/lib/db/strike-key-repository.test.ts` — conditions 2, 3, 4 and 8:
  the stored shape is one plaintext row per account with no transform, a later
  save replaces it, an absent key reads as `null` and a forget is a no-op, the id
  list reports primary keys without values, and the clearer empties the store. Its
  cases are "round-trips a stored key across closing and reopening the database",
  "overwrites the key for the same source", "reads null for a source that never
  opted in", "reads null once the key is forgotten", "never returns a key stored
  for another source", "reports every stored source id even when it has no source
  row", "reports the source ids that hold a key and no key value", "keeps the key
  out of the source list read", and "empties every key and the deletion survives a
  reopen".
- `apps/web/src/app/(app)/sources/_components/strike-key-form.test.tsx` —
  conditions 1, 5 and 6: the opt-in is off by default and with it off nothing
  durable is written, the value enters no cache, and it reaches no rendered node
  and no log sink. Its cases are "keeps the opt-in off by default and states the
  key is not kept", "states the key is stored on this device once the opt-in is
  chosen", "stores nothing unless the opt-in is chosen", "stores the key on this
  device when the opt-in is chosen", "never renders the key and clears it once the
  source is added", "keeps the stored key out of the DOM, the caches and every log
  sink", and "keeps the key out of every log sink".
- `apps/web/src/hooks/use-source-intake.test.tsx` — conditions 1, 5, 10 and 11:
  nothing durable is written without the opt-in, the key enters no query or
  mutation cache, no request carries it, and the account is written before the key.
  Its cases are "stores the key only when the user opts in", "stores nothing when
  the user does not opt in", "adds a key to an existing account without adding a
  source", "keeps the stored key out of the query and mutation cache", "issues no
  network request when the key is stored or read", and "reports a storage refusal
  when an opted-in key cannot be stored".
- `apps/web/src/lib/db/client.test.ts` — condition 12: the schema stays ADR-0019's,
  with `strike-keys` registered and carried forward rather than redefined. Its case
  is "declares version 6 with the events, deposits, sources, strike-keys,
  addresses, utxos and transfer-groups stores".
- `apps/web/src/lib/sources-store.test.ts` — conditions 3 and 9: forgetting a key
  is a write separate from the source, and removing a source forgets its key
  without touching another source's key. Its cases are "forgets the removed
  source's key without touching another source's key" and "keeps forgetting a key
  separate from the source".
- `apps/web/src/app/(app)/sources/_components/remove-source-dialog.test.tsx` —
  condition 9, and condition 7's closing clause that revoking the key at Strike
  remains the user's separate step: a refused removal forgets nothing, and the
  dialog names the revocation the app cannot perform. Its cases are "reminds the
  user to revoke a stored key", "shows the revoke line for a refused account that
  holds a key", and "does not mention revocation when the source holds no stored
  key".
- `apps/web/src/app/(app)/settings/_components/settings-screen.test.tsx` —
  conditions 7 and 8: keeping the key is reversible from Settings without removing
  the source, and delete-all clears every local record. Its cases are "forgets the
  stored key from settings without removing the source", "hides the key card when
  a Strike account holds no key", "deletes every local record once confirmed", and
  "surfaces a storage failure when the key cannot be forgotten".
- `apps/web/src/lib/local-data.test.ts` — condition 8: delete-all clears the
  stored keys through the registered local-data clearer. Its case is "empties the
  strike key store and the deletion survives a reopen".
- `apps/web/src/lib/backup/assembly.test.ts` — conditions 4 and 10: the export is
  the only value reader, listing ids and then reading each account's key one at a
  time, and an opted-in key does ride in the payload. Its cases are "carries a key
  only for the sources that opted in", "carries no key at all when no source opted
  in", and "resolves key presence from the key record, not the kind".
- `apps/web/src/lib/backup/codec.test.ts` — condition 10: the key exists only
  inside the AES-256-GCM ciphertext under the passphrase-derived key. Its case is
  "keeps the stored Strike key out of the file's plaintext".
- `apps/web/src/lib/backup/restore.test.ts` — condition 10: a restore replaces the
  `strike-keys` store with the keys the file names, and no others. Its case is
  "restores only the strike keys the file names".
- `apps/web/playwright/sources.spec.ts` — conditions 1 and 2 across a reload, and
  §10's stored-key notice in the shipped copy. Its case is "stores a strike key on
  this device only after opting in". The notice's wording is the overstatement
  #318 corrects; the case asserts it as shipped, not as correct.

## Consequences

- **The record adds no behaviour and no test.** The tree already holds every case
  named above; this record only says where they are. No store, field, route,
  backup member or schema version moves, so ADR-0019's versions and
  `docs/design/schema-versions.md` are untouched.
- **The statements no test can hold stay risks, not evidence.** ADR-0047 §2's four
  exposure bullets — that anything able to read the origin's IndexedDB can read the
  key, that the browser may evict the store, that live browser storage is
  unencrypted, and that the strict Content-Security-Policy is not shipped (#193) —
  cannot be falsified by any of the twelve files. §10's clause that a read-only
  scope is the user's assurance rather than something this app verifies against
  Strike is the same, and §11's choice of message remains ADR-0024's and
  ADR-0028's. This record names them as risks and claims no test for them.
- **Whether a record must cite openable evidence at all is #323's.** This record
  introduces no such rule; it corrects one instance, and #323 decides the general
  one.
- **#318 owns the stored-key notice's wording.** "stored on this device and never
  leaves it" is quoted here only as ADR-0047 §10 quotes it, and this record claims
  nothing about its wording.
- **The followable path is the register.** ADR-0047 is not edited and gains no
  back-reference, so a reader who opens it alone still meets the original pointer.
  The index's row for this record names the superseded sentence, which is where the
  correction is joined to it.
