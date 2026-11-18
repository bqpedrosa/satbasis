# A module with no mutable node owes no mutation evidence

Date: 2026-11-18

## Context

`pnpm check:mutation-evidence` failed a change that touched a module declaring
only types, with a message nothing could satisfy:

```
::error::packages/core/src/chain-state/repository.ts changed and no test was run
against a mutant of it: packages/core/reports/mutation/pull-request.json does not
cover it.
```

Stryker builds its JSON report from mutant results only, so a module with no
mutable node leaves no `files[...]` entry, and the check reads that absence as
"no test was run". The class is not hypothetical and was not dodged in three
places: `packages/core/src/ledger/repository.ts`,
`packages/core/src/sources/repository.ts` and
`packages/core/src/sources/strike-key-repository.ts` declare only types, are
matched by core's `include`, and are named by no `exclude`. #182 declared the
chain-state port on `chain-state/index.ts` instead of a `repository.ts` so the
barrel exemption covered it, and
[ADR-0026](../../design/adr/0026-chain-state-is-derived.md) calls that detour
temporary and this issue's. `apps/api/src/lib/types.ts` is the same shape kept
passing by a hand-written `exclude` entry in `scripts/lib/mutation-packages.json`:
the api entry's `exclude` reads `^apps/api/src/lib/(env|types)\.ts$`.

[ADR-0010](0010-the-loop-runs-no-mutation.md) hands the type-only rule to #197,
and [ADR-0015](0015-the-gate-reads-coverage-of-the-changed-lines.md) §"What
remains" keeps `pnpm check:mutation-evidence` as the command a person runs
against their own tree, with three failing shapes. This record narrows one of
them and leaves the report's own verdicts where they stand.

## Decision

**A module that declares nothing executable is asked for no evidence, and the
decision is read from the module's own source.** `declaresBehaviour` in
`scripts/lib/mutation-evidence.mjs` reads a source and answers whether it declares
anything a mutant could rewrite. A module whose top-level statements are all
`import` (value or `type`), `export type`, `export interface`, `type`,
`interface`, `declare`, `export { … }` or `export *` declares no mutable node, so
the selection drops it: it is neither judged nor listed by the success line. Every
other module — one carrying a `const`, a function, a class, an enum, a default
export, or a type beside any of those — is selected and judged exactly as before.

**The reader is injected.** `selectChanged` takes `readSource(repositoryRelativePosixPath) → string | null`;
`null` means "cannot tell" and keeps the file selected. `scripts/mutation-evidence.mjs`
and `scripts/lib/mutation-changed.mjs` each pass a closure that catches its own
read error, so the library keeps its no-filesystem, no-git contract and its rules
stay pinnable from a string.

**A source the scan cannot account for is behaviour.** The scan blanks comments
and string literals first, so a comment that reads like code does not exempt a
module and a `;` inside a string cannot cut a statement. It splits the module into
semicolon-terminated top-level statements, ends an `interface`, `declare module`
or other block declaration at its closing brace, and reads the head of each
statement. A head outside the list, a trailing remainder with no `;`, or an
unbalanced bracket makes the module behaviour — the direction that cannot hide a
mutant. It relies on the formatter's semicolons; a file it cannot read stays
judged.

**The report keeps its own verdict.** `recordedFiles` subtracts the change's own
type-only modules from the files the stale scan reads, so a report written from
another tree still fails for every file it records and a type-only module is never
named stale. `missingFromReport`, `uncoveredMutants` and `survivingMutants` read
the report as they read it today: an entry carrying a `NoCoverage` mutant fails
whatever the module now declares, so a misclassification cannot weaken a report
with something to say.

**No path list is needed.** The rule reads the module rather than a configuration
entry, so a new type-only module passes at a path no `include`/`exclude` pair
names. The two path-shaped excludes the tree already carries stay — the api entry
`^apps/api/src/lib/(env|types)\.ts$` and the web entry `^apps/web/src/lib/env\.ts$`
— because a redundant entry is harmless and the rule must not depend on one.

## Consequences

- `scripts/lib/mutation-evidence.mjs` carries `declaresBehaviour`, `recordedFiles`
  and the reader argument; `scripts/mutation-evidence.mjs` and
  `scripts/lib/mutation-changed.mjs` both read them, so the person's command and
  the on-demand pass cannot drift.
- `scripts/mutation-evidence.test.mjs` pins the taxonomy from strings — `an
  interface`, `an ambient declaration`, `a side-effect import`, `a re-export`, `a
  comment that reads like code` as declaring no behaviour, and `an exported
  const`, `a class`, `an enum`, `a type beside a const`, `statements without
  their semicolons`, `an unbalanced bracket` as behaviour — beside the selection
  cases `leaves a type-only module unselected at a path no config names`, `keeps
  a module that declares a type and one executable statement` and `drops a
  type-only module beside a module with behaviour`, and the command-level shapes
  `passes a change whose sources declare only types, with no report at all`,
  `passes a change whose sources declare only types beside a report already there`,
  `asks a type-only module for no evidence beside a module with behaviour`,
  `fails a changed file the report omits while its mutants exist`, `fails a
  report written from another tree even beside a type-only module`, `fails every
  file a report written from another tree records`, `fails a NoCoverage mutant
  in a module that declares a type beside a const` and `judges a
  report entry whatever the module now declares`.
  `scripts/lib/mutation-changed.test.mjs` pins the same selection through
  `runsFor` and `judge`. `pnpm test:scripts`, inside `pnpm lint`, runs them.
- `pnpm check:mutation-evidence 78d4fd6`, the command run against the base this
  branch's diff is read from, printed `Mutation evidence: no changed sources to
  cover.` and exited 0, for a diff whose only new source is
  `packages/core/src/chain-state/repository.ts` — the port
  [ADR-0026](../../design/adr/0026-chain-state-is-derived.md) decided moves back
  beside `row.ts`, and the move landed with this change. A fresh checkout can
  re-run it against any base, and `packages/core/src/ledger/repository.ts`,
  `packages/core/src/sources/repository.ts` and
  `packages/core/src/sources/strike-key-repository.ts` are the class the tree
  already carried; `apps/web/src/lib/utils.ts` (a lone
  `export { cn } from "cn";`) is the live re-export the rule reads without an
  exclude entry.
- `docs/agents/test-strategy.md` and `CONTRIBUTING.md` §8.5 state the exemption
  beside the three shapes that still fail, so the standard and the command state
  one rule.
- What it answers: [ADR-0010](0010-the-loop-runs-no-mutation.md) `:73-75`
  ("#197 still owns giving a type-only module a rule there") and
  [ADR-0015](0015-the-gate-reads-coverage-of-the-changed-lines.md) §"What
  remains". No accepted record is edited; this one is what a reader of those
  sentences is sent to.
