# ADR-0140: The Settings trust-copy citations are corrected by supersession

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-30
- Issues: #12
- Reads: ADR-0055 (the record whose `Reads:` pointer and §"What the copy may
  still say" heading citation this record replaces), ADR-0047 (the record whose
  two copy-key pointers this record replaces), ADR-0056 (the record whose
  "What stands in ADR-0055" key name this record replaces), ADR-0138 (the
  record whose `Reads:` heading pointer this record replaces),
  `docs/design/field-lists/settings.md` §Your data & privacy and §Backup,
  `apps/web/messages/en.json` (`Settings.privacy.statement`,
  `Settings.privacy.legal`, `Settings.backup.notEncrypted`),
  `docs/design/glossary.md` (the Strike-key entry), and
  `docs/design/adr/README.md` (the append-only rule this record follows)
- Supersedes: citation clauses in ADR-0055 (its `Reads:` pointer and
  §"What the copy may still say" heading citation), ADR-0047 (§2's two copy-key
  pointers), ADR-0056 (§"What stands in ADR-0055"'s key reference) and ADR-0138
  (its `Reads:` heading pointer), quoted here because what this record corrects
  is references and key names. Nothing those records decide moves, no accepted
  record is edited, and the historical narration of #325/#376–#378 in ADR-0055
  is read as naming the notice under the key it had then, now
  `Settings.privacy.statement`.

  1. ADR-0055's `Reads:` pointer (`0055:15-16`): "`docs/design/field-lists/settings.md`
     §Trust statement (the copy that mirrors `README.md` and
     `CONTRIBUTING.md` §5.4)". Replaced by `docs/design/field-lists/settings.md`
     §Your data & privacy (the section whose copy mirrors `README.md` and
     `CONTRIBUTING.md` §5.4).
  2. ADR-0055 §"What the copy may still say"'s citation (`0055:162-164`):
     "`docs/design/field-lists/settings.md` §Trust statement's mirror
     requirement stays satisfied because the copy the standard describes is
     about transmission and the new clause is about what the exported file
     carries." Replaced by: `docs/design/field-lists/settings.md` §Your data &
     privacy's mirror requirement stays satisfied because
     `Settings.privacy.statement` describes what leaves the device in the
     exported backup while `README.md:13` and `CONTRIBUTING.md` §5.4 describe
     transmission.
  3. ADR-0047 §2's two copy-key pointers (`0047:49,51`):
     "`Settings.trust.eviction`" and "`Settings.trust.storage`". Replaced by
     `Settings.backup.notEncrypted`, the single caveat that now states live
     browser storage is not encrypted and the browser may clear it.
  4. ADR-0056 §"What stands in ADR-0055"'s key reference (`0056:68`):
     "`Settings.trust.shared`". Replaced by `Settings.privacy.statement`, the
     notice whose scope stays divided from `Sources.strikeKey.privacyStored`.
  5. ADR-0138's `Reads:` pointer (`0138:15`): "`docs/design/field-lists/settings.md`
     §Backup and §Trust". Replaced by `docs/design/field-lists/settings.md`
     §Backup and §Your data & privacy.

## Context

#12 deletes `Settings.trust.*` from `apps/web/messages/en.json`, renames the
`### Trust statement` heading of `docs/design/field-lists/settings.md` to
`### Your data & privacy`, moves the shared notice to
`Settings.privacy.statement` and condenses the storage/eviction caveat into
`Settings.backup.notEncrypted`. The current specification pages, the glossary's
Strike-key entry and the rendered tests follow the code.

Accepted records still cited the old heading or key names. A specification
document is the current specification and is updated as the system changes,
while an accepted record keeps its bytes; ADR-0056 set the precedent that a
moved heading cited by an accepted record gets a new record naming it.

## Decision

### The cited heading is §Your data & privacy

The Settings field-list section that carried the trust copy is now
`docs/design/field-lists/settings.md` §Your data & privacy. ADR-0055's `Reads:`
pointer and its §"What the copy may still say" citation, and ADR-0138's `Reads:`
pointer, name that section. The mirror requirement they cite stays satisfied by
`Settings.privacy.statement`, which states the descriptor and stored exchange
key leave the device only inside the exported encrypted backup and direct
requests to the issuing exchange.

### The moved notices are cited by their current keys

The notice ADR-0055 and ADR-0056 named `Settings.trust.shared` is now
`Settings.privacy.statement`; its division of scope from
`Sources.strikeKey.privacyStored` stands. The eviction and storage notices
ADR-0047 named `Settings.trust.eviction` and `Settings.trust.storage` are now
the one caveat `Settings.backup.notEncrypted`.

## Consequences

- **The current heading and keys are named by paths a fresh checkout carries.**
  `rg -n '^### ' docs/design/field-lists/settings.md` prints
  `### Your data & privacy` and no `### Trust statement`;
  `rg -n 'Settings\\.privacy\\.statement|Settings\\.backup\\.notEncrypted'
  apps/web/messages/en.json docs/design/field-lists/settings.md
  docs/design/glossary.md` prints the copy keys and the glossary's Strike-key
  entry.
- **The copy is held by unit and browser cases.**
  `apps/web/src/app/(app)/settings/_components/settings-screen.test.tsx`'s
  "renders the privacy card statement and the legal disclaimer once" and
  "reduces the Backup caveat to one sentence", and
  `apps/web/playwright/settings.spec.ts`'s "renders the privacy card and the
  legal disclaimer once", assert the statement, legal line and caveat copy.
  The Strike-key privacy copy remains asserted by its own source intake and
  settings cases.
- **The superseded citations stay printed from their records.** ADR-0055 at
  lines 15–16 and 162–164, ADR-0047 at lines 49 and 51, ADR-0056 at line 68
  and ADR-0138 at line 15 still print the old citations because no accepted
  record is edited.
- **No decision moves and no test reads an ADR.** This record corrects
  references only; it changes no behavior, store, schema, copy or rendered
  string, and its sentences are read rather than executed.
