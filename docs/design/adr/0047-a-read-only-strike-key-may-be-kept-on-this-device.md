# ADR-0047: A read-only Strike key may be kept on this device

- Status: Accepted
- Date: 2026-11-06
- Issues: #150
- Reads: ADR-0019 (declares `strike-keys` at schema version 3 and hands the
  plaintext question to #150), ADR-0023 (a source is the account; key presence is
  a read of the key record; D3 refuses removal while the account owns events; R8
  keeps the key and source deletions in separate writes; R9 clears the keys with
  delete-all), ADR-0020 and ADR-0021 (the `.zksats` payload and the restore that
  replaces the stores), ADR-0024 and ADR-0028 (where a failed write reports),
  ADR-0017 point 5 (the key is read at the call site)
- Supersedes: none. ADR-0019's hand-off is answered rather than narrowed, and
  ADR-0023's key rules stand.

## Context

ADR-0019 decides the schema policy and leaves one question to this record:
"`strike-keys` holds the exchange key in plaintext. Whether that is acceptable is
a separate decision about a credential, held for a maintainer in #150; this
record decides only that the store's version is append-only."

#96 / PR #147 shipped the opt-in, the `strike-keys` store and the read path. This
record decides whether keeping the key there is acceptable, and states the
conditions that shipped feature already honours and what the storage does not
guarantee, so a reader can see the exposure rather than a summary of it.

## Decision

A read-only Strike key **may** be kept on this device, on these conditions.

**1. The opt-in is explicit and off by default; with it off nothing durable is
written.** The key intake carries one checkbox (`Sources.strikeKey.optIn`),
unchecked until the user chooses it. With it off, submitting the intake writes no
`strike-keys` row, and the value lives only in the form's memory for the session
and is dropped once the account is added. A key may be added to a `strike`
account that already holds statements; the account row is written once
(ADR-0023 D1).

**2. The stored shape is one plaintext row per account, and the storage
guarantees less than a vault.** A row is `{sourceId, key}` (`StoredStrikeKey`)
with the key verbatim — no application-level encryption, no transform of the
value — keyed by the source id, and it survives a reload until it is forgotten.
What this does **not** guarantee:

- anything able to read the origin's IndexedDB — the browser profile on disk, or
  a script the origin runs — can read the key;
- the browser may evict the origin's storage, so the row can disappear without
  the user asking (ADR-0024, `Settings.trust.eviction`);
- only the exported `.zksats` file is encrypted; live browser storage is not
  (`README.md` Principles, `CONTRIBUTING.md` §5.4, `Settings.trust.storage`);
- the no-third-party-script rule that keeps a foreign script out of the origin
  rests on a strict Content-Security-Policy the app does not yet ship (#193), so
  today it is a rule the project keeps rather than a header the browser enforces.

**3. The store's field semantics are fixed.** `sourceId` is the primary key, so
an account holds at most one key and a later `saveStrikeKey` for the same account
replaces the stored value. An account with no stored key reads as `null` rather
than throwing, and `forgetStrikeKey` on an absent row is a no-op. The id list
reports the store's primary keys, so it also reports a key whose source row is
gone. A key the intake rejects is never written: validation runs before the
account is resolved.

**4. The value is read by source id and never through a list.** `readStrikeKey`
is the only value access (ADR-0023, "Feed versus kind"). The only bulk read is
`listStrikeKeySourceIds`, which is implemented from the store's primary keys and
returns source ids with no value. Today's only value reader is the encrypted
backup export, which lists the ids and then reads each account's key one at a
time.

**5. The key never enters the TanStack Query or Mutation cache.** The only cached
artefact of this store is the source-id set under `QUERY_KEYS.strikeKeys.all`. The
value is a function argument at its call site — never a query key, a query
payload, a mutation variable, or a mutation's data or result.

**6. The key is never rendered and never logged.** The field is masked, the value
is cleared once the write succeeds, and it reaches no rendered node, log sink or
error report (`CONTRIBUTING.md` §5.4 and §7.6).

**7. Keeping the key is reversible from Settings.** One confirmed action
(`Settings.strikeKey.action`) forgets every stored key by walking the id list and
deleting each row without reading any credential. It leaves the `strike` account
and its ledger untouched, and revoking the key at Strike remains the user's
separate step (`Settings.strikeKey.confirmDescription`).

**8. Delete-all clears the stored keys.** They are cleared through the registered
local-data clearer alongside the ledger, the sources and the chain state, together
with the preferences, the locale cookie, the persistence-request flag and the
query cache; the deletion survives a reopen (ADR-0023 R9).

**9. Removing a `strike` account forgets its key, within two limits.** The
account is `strike`; the legacy `strike-api` string is normalised to it at the
source read and the backup parse and is not a kind the user can hold (ADR-0023).
Removal is refused while the account owns events, so a refused removal forgets
nothing (D3). The key deletion and the source deletion are separate writes, so a
failure between them leaves the source stored without its key (R8).

**10. What "the key leaves the device" means.** The app never sends the key to
`apps/api`, and Strike is the only party it may be sent to; no such call exists
yet, so today's check is a local length check and the key's read-only scope is the
user's assurance rather than something this app verifies against Strike (#33).
An opted-in key does travel in an exported backup: it is a `.zksats` payload
member written only inside the AES-256-GCM ciphertext under a passphrase-derived
key (ADR-0020), and a restore replaces the `strike-keys` store with the keys the
file names (ADR-0021). No statement in this record therefore claims the key never
leaves the device; the intake's stored-key notice
(`Sources.strikeKey.privacyStored`, "stored on this device and never leaves it")
is the overstatement #318 corrects.

**11. The write's order is the account first, the key second, and its refusal is
ADR-0024's and ADR-0028's to state.** The account row is resolved — and for a new
account written — before the key is saved, so a refused key write leaves the
account stored without a key. Which message that refusal shows is decided by
ADR-0024 and ADR-0028, not here; the open gap in it is #317 (the control shows the
shared "couldn't save" copy after the account row has landed), and the statements
intake carries the sibling defect in #236.

**12. The schema stays ADR-0019's.** `strike-keys` was declared at schema version
3 by #147, with `sourceId` as its primary key and no `upgrade()`. The version and
its register are ADR-0019's and `docs/design/schema-versions.md`'s; this record
takes no version and changes no store, index or field.

## Consequences

- **The exposure ADR-0019 handed here is accepted.** A key kept on this device is
  readable by anything that can read the origin's IndexedDB, and that is the risk
  a maintainer approves on this diff rather than one the record can remove.
- **The alternative was not taken: refusing local persistence.** The key would
  stay in the form's memory only, and the reason the opt-in exists — not pasting
  the key again after a reload — would go. The opt-in makes the exposure the
  user's choice, and the copy at the control is where that choice is presented.
- **#317 and #318 remain open and are named here**, so neither is left as an
  observation. Neither is repaired by this record, and neither is a behaviour the
  record asserts as correct.
- **No ledger event, stored shape, backup member, route or schema version
  moves.** `strike-keys` stays at version 3, and the backup payload's membership
  stays ADR-0020's.
- **This record states behaviour the tree already has and adds no test.** The
  cases that would fail if a claim above were wrong are named in #150's criteria;
  the tree's existing tests already hold them.
- **This record and its README row sit on a protected path**: the engine stages
  the change and pauses for a maintainer to approve the diff before it is
  committed.
