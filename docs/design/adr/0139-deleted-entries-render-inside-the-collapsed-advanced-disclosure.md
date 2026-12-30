# ADR-0139: Deleted entries render inside the collapsed Advanced disclosure

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-30
- Issues: #12
- Reads: ADR-0128 (the record whose Settings placement clause this supersedes),
  `apps/web/src/app/(app)/settings/_components/settings-screen.tsx`,
  `apps/web/src/app/(app)/settings/_components/settings-screen.test.tsx`,
  `apps/web/playwright/settings.spec.ts`, `docs/design/app.md` §Settings,
  `docs/design/field-lists/settings.md` §Deleted entries and §Advanced /
  technical details disclosure, and `docs/design/adr/README.md` (the
  append-only rule this record follows)
- Supersedes: ADR-0128 §"Read-only Deleted entries list on Settings"'s first
  sentence: "`SettingsScreen` mounts a Deleted entries card after the stored
  Strike key card and before Delete all local data (`settings-deleted-entries`)."
  Nothing else in ADR-0128 is edited or superseded: the provenance fields,
  no-new-Dexie-version rule, v5 payload carriage, read-only list, formatting,
  fallbacks, deterministic order, invalidation and retention all stand, and no
  accepted record is edited.

## Context

ADR-0128 decided a read-only Deleted entries list rendered in Settings between
the stored Strike key card and Delete all local data, visible by default. #12
simplifies the Settings composition: the page keeps Preferences, Backup, the
conditional Strike API key card, Your data & privacy and Delete all local data
visible, and folds Deployment and Deleted entries into a collapsed
`Advanced / technical details` disclosure below them.

The list's behavior, copy and read-only guarantee do not change; only where the
card sits and its default visibility do. The current specification pages and
the Settings tests follow the code, and because the log is append-only
(`docs/design/adr/README.md`), the changed placement decision is a new record
naming the clause it supersedes rather than an edit of ADR-0128.

## Decision

### The deleted entries list sits inside the Advanced disclosure

`SettingsScreen` mounts the unchanged Deleted entries card inside the
`Advanced / technical details` disclosure (`Settings.advanced.title`), after
the Deployment card, below Delete all local data. The disclosure is collapsed
on load, so the Deleted entries card is hidden and unreachable by keyboard and
screen readers until the disclosure control is opened; opening reveals
Deployment and Deleted entries together. The disclosure control is a focusable
button with `aria-expanded`/`aria-controls` and a minimum height of 44px on
mobile.

### ADR-0128's list decision stands in full

The tombstone's optional provenance fields, the delete-time capture, legacy
reads, backup format version 5, no new Dexie version or backfill, the
read-only rendering with no restore or un-delete control, the row fields and
fallbacks, deterministic order, empty and error states, and invalidation across
delete, undo, delete-all and restore remain exactly ADR-0128's. This record
moves the card's placement and default visibility only.

## Consequences

- **The superseded clause stays printed from ADR-0128's record.** That record
  still prints its placement sentence at lines 106–112, because it is not
  edited; this record is where the replacement is found.
- **The placement and disclosure are held at the unit and browser seams.**
  `apps/web/src/app/(app)/settings/_components/settings-screen.test.tsx`'s
  "renders every settings section in order with the advanced cards collapsed"
  asserts Deleted entries sits after Delete all inside the disclosure and is
  hidden while collapsed, and "opens the Advanced disclosure to reveal
  Deployment and Deleted entries unchanged" asserts opening reveals both;
  `apps/web/playwright/settings.spec.ts`'s "keeps Advanced / technical details
  collapsed until opened" asserts the collapsed default, hidden contents,
  44px control height, and both cards visible once opened. The unchanged list
  behavior stays held by `use-deleted-events.test.tsx`,
  `deleted-entries-card.test.tsx` and the Settings Playwright flow.
- **The current specification states the new placement.**
  `docs/design/field-lists/settings.md` §Deleted entries and §Advanced /
  technical details disclosure and `docs/design/app.md` §Settings name the card
  inside the collapsed disclosure below Delete all local data.
- **No other decision moves.** No route, nav destination, store, schema,
  backup format or Settings copy changes, and no accepted record is edited.
