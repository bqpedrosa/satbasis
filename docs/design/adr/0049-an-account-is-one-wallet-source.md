# ADR-0049: An account is one wallet source

- Status: Accepted
- Date: 2026-11-08
- Issues: #345
- Reads: ADR-0036 (the record whose intake premise this one overtakes), ADR-0023
  (a `Source` is the account), ADR-0027 §Identity (why only the outflow side
  broke), ADR-0021 (a restore writes the file's rows as stored)
- Supersedes: ADR-0036 §"One descriptor is one movement, and one elected source
  writes it", its opening sentence — "Two sources over one descriptor are one
  wallet's keys, so one on-chain movement is one outflow" — as a licence for
  intake to create that state. Intake now refuses it. Everything else in that
  section stands: the group read through `listWalletDescriptors`, the total
  order, the non-elected source's behaviour and the removed-writer case are the
  read path for a log an older build already wrote. ADR-0036 is not edited.

## Context

`assertLabelAvailable` was the only guard on source creation. A wallet intake
could therefore add one account twice under two labels, and the two spellings of
one account key made that state easy to reach: `validateDescriptor` accepts a
`zpub` and an `xpub`, and `bip84.ts` derives addresses from the key material and
ignores the version bytes, so `zpub…` and `xpub…` are one account.

ADR-0036 anticipated two sources over one descriptor and made the log correct
through an election: `descriptorGroupOf` groups sources by descriptor and
`electedSourceOf` lets one of them write the movement. The election decides by
the stored descriptor **string**, which is right for a log an older build wrote
and insufficient as an intake rule. Where the two strings differ by their
version prefix, the strings are not equal, no group forms, and each source writes
a `selfTransferOut` at `${walletId}:${txid}` for the same spend — so the walk
consumes the same coins twice and reports `unbackedSats`. Receipts do not fail
this way: an output's decision id comes from the outpoint (`makeObservedBase`),
so the first writer wins, which is ADR-0027 §Identity holding rather than a
second gap.

The state is worth refusing rather than electing away: a second source over one
account costs a second scan of the same addresses, a second chain-state
partition, and a receipt whose `sourceId` is whichever scan wrote first. A
person settled on 2026-11-08 that one account is one source.

## Decision

### Intake compares key material, not strings

`packages/core/src/wallet/descriptor.ts` exports `descriptorKeyMaterial(raw):
string | null`: the base58-decoded payload's bytes 13..78 — the 32-byte chain
code and the 33-byte public key — hex-encoded, with the value trimmed the way
`validateDescriptor` trims it. A value that does not decode to the 82-byte
serialized payload yields `null` and never a throw. The function is a pure
function over a string in `wallet/`, so it belongs in core (ADR-0004) and the
store check does not.

Bytes 13..78 exclude the four SLIP-132 version bytes the two spellings differ
by, so one account has one key material whatever its prefix. It also excludes
the depth, fingerprint and child number, which is what lets two accounts of one
seed — two different child numbers, two different key materials — stay two
accounts.

The offset is declared beside `EXTENDED_KEY_LENGTH` in the same module.
`bip84.ts` keeps its own `CHAIN_CODE_OFFSET` and `PUBLIC_KEY_OFFSET` private
because it derives from them, and that module is not the place to share them: a
copy in `descriptor.ts` that later drifts in meaning is a review finding, and
the two functions never read the same field for the same reason.

### The store refuses a second source over a stored account

`apps/web/src/lib/sources-store.ts` gains `assertDescriptorAvailable` and
`DuplicateSourceDescriptorError` beside `assertLabelAvailable`.
`beginWalletSource` calls it after the label guard and before
`sourceRepository.saveWalletSource`, so a refusal writes no `sources` row and
starts no scan — `use-source-intake.ts`'s `submitWalletDescriptor` reaches
`runWalletScan` only after `beginWalletSource` returns.

The guard reads the stored descriptors through
`sourceRepository.listWalletDescriptors()` — ADR-0036's own read, which returns
`kind: "wallet"` rows only — and names the matching source through
`listSources()`, because the descriptor is a `Wallet` field and no list read
returns it. The refusal therefore carries the stored label and never the
descriptor (CONTRIBUTING §5.4;
`docs/design/field-lists/sources.md` §"`Wallet.descriptor` kept out of the
list read").

Four things the guard deliberately does not do:

- **It does not consult the label.** `beginWalletSource` still runs the label
  check first, so a submission that collides on both reports
  `duplicateLabel` and no existing wallet-intake refusal changes meaning.
- **It does not consult the stored source's status.** A wallet whose scan failed
  is stored `error` with its descriptor and still owns its account.
- **It does not treat `null` as a match.** A stored descriptor that does not
  decode yields `null` and refuses nothing; an incoming descriptor that yields
  `null` is left to `validateDescriptor`, which runs first and refuses it in
  words.
- **It is not a validator.** Prefix, network, checksum, depth and account type
  stay `validateDescriptor`'s; a duplicate is not a `DescriptorValidationReason`,
  because core cannot see the stored set and a reason carries a prefix rather
  than an identity.

### The refusal is the descriptor's, not the label's

`CreationOutcome` in `use-source-intake.ts` gains
`{ ok: false; reason: "duplicateDescriptor"; label }`; `createOrRefuse` maps
`DuplicateSourceDescriptorError` to it beside `duplicateLabel`, and the two
statement intakes and the key intake compile and behave unchanged because they
branch on their own reasons.

The descriptor form keeps a conflict state of its own rather than smuggling the
refusal through `invalid`, which is a `DescriptorValidation`: it is set from the
refusal, cleared on submit and on the descriptor's change exactly as `invalid`
is, and folded into the `failureMessage` derivation the descriptor field already
renders through (`aria-invalid`, `data-testid="wallet-descriptor-error"`). The
entered descriptor stays in the field, because the refusal did not accept it and
the user must see what was refused; the label field's own error stays the
label's.

### The election stays

Nothing ADR-0036 §"One descriptor is one movement…" defines about the read path is
withdrawn. A log written by an older build can still hold two sources over one
descriptor, and that log is still read correctly: the group read, the total
order (ascending `createdAt`, then id in code-unit order), the non-elected
source's silent observation and the removed-writer case all stand, and their
cases are unchanged. This record overtakes only the premise that intake may
create the state.

## Consequences

- A second wallet source over a stored account is refused at creation, naming
  the stored source, and writes no source, address, utxo or chain-state row.
  `packages/core/src/wallet/descriptor.test.ts` holds the key-material cases
  (`descriptorKeyMaterial`), `apps/web/src/lib/sources-store.test.ts` the store
  refusals and their non-refusals,
  `apps/web/src/hooks/use-source-intake.test.tsx` the refusal at the intake seam
  with no scan started, and
  `apps/web/src/app/(app)/sources/_components/wallet-descriptor-form.test.tsx`
  the rendering and the two slots. `pnpm test:unit` runs all four.
- The election keeps its cases: `packages/core/src/chain-state/spend.test.ts`'s
  C41/C43 cases and `apps/web/src/lib/db/wallet-spends.test.ts`'s "C41, C43 — two
  sources over one descriptor write one outflow" pass unchanged.
- Two accounts of one seed remain two sources: their key materials differ by the
  child number, which bytes 13..78 exclude from the comparison's subject.
- `docs/design/field-lists/sources.md` states the rule and the refusal beside the
  label's, and names the intake guard among the readers of
  `listWalletDescriptors`.

### Residue this record accepts

- **A pair an older build already stored is not cleaned up.** There is no
  migration, no schema version and no merge; such a source keeps its rows, its
  chain-state partition and its receipts, and reads through ADR-0036's election.
- **What that pair already wrote is not repaired.** An `unbackedSats` figure a
  double-counted walk produced stays in the log until the events behind it are
  dealt with by hand; this change writes no repair event and has no delete path
  (ADR-0023).
- **Removing the stored source can be refused.** ADR-0023 D3 refuses the removal
  of a source that owns ledger events, so the operator who reaches for removal to
  clear a duplicate pair may be left with it. This record states the choice rather
  than adding a cascade.

## Non-goals

- Cleaning up a duplicate already stored, and repairing the events it wrote.
- Removing the election, `descriptorGroupOf`/`electedSourceOf` or the C41/C43
  cases.
- A duplicate guard on any intake other than a wallet descriptor: a `strike` or
  `coinbase` account has no identity but its label (ADR-0023), so the label rule
  is that intake's whole guard.
- Enforcing the guard on a backup restore, which writes the file's rows as
  stored exactly as the label rule is not enforced there (ADR-0021).
- Refusing non-native-segwit, multisig or non-BIP39 descriptors, which
  `validateDescriptor` already refuses before the guard runs.
