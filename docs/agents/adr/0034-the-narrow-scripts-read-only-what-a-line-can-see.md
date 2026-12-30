# ADR-0034: The narrow scripts read only what a line can see

- Status: Accepted
- Date: 2026-12-30
- Reads: `scripts/check-constants.mjs`, `scripts/check-hooks.mjs`,
  `scripts/check-response-envelope.mjs`, `scripts/mwg.mjs`, their tests,
  `CONTRIBUTING.md` §§4.4, 4.7, 7.2, 7.3.3

Four narrow scripts move a review finding into a line check or the guidance
wrapper without claiming more than a line can read. Their rules live in
`CONTRIBUTING.md`; their rationale and deliberate limits were only in their
headers until #10. This record keeps the decisions and leaves each header to
say what it decides and its blind spots.

## Decision

- **`scripts/check-constants.mjs` reads initializers.** Biome's naming
  convention selects declarations by kind, modifier and scope only, so it cannot
  tell a static array, `as const`, `Object.freeze` or primitive literal from a
  client or repository declared with `const`. The check inspects the module-scope
  initializer to apply §4.4; everything outside that stays the review's.
  `scripts/check-constants.test.mjs` pins both sides.
- **`scripts/check-hooks.mjs` reads one import and one sibling path.** It treats
  a module as a React Query hook by its TanStack Query import and asks for a
  sibling test file next to it; one hook per file, composition and the rest of
  §7.3.3 stay the review's. `scripts/check-hooks.test.mjs` pins the shapes.
- **`scripts/check-response-envelope.mjs` reads declarations at column zero
  only.** The package barrels legally re-export the envelope's types and
  helpers, so imports and `export … from` never count as a second declaration,
  while a column-zero declaration does. It cannot see a helper building the same
  shape under another name, an inline literal, a keyword and name split across
  lines, an indented declaration inside a namespace, or a package outside
  `apps/*/src` and `packages/*/src`; those stay the review's. The walk is the
  whole tree, not the diff. `scripts/check-response-envelope.test.mjs` pins the
  accepted and rejected shapes.
- **`scripts/mwg.mjs` runs the installed guidance corpus with telemetry off and
  its temporary directory inside the tree.** `retrieve` writes anything over the
  CLI's print limit to the platform temp directory, which on macOS resolves
  outside the reading harness's allowlist, and the CLI takes no output-dir flag;
  so all the platform temp-directory names are pointed at `.factory/tmp` and the
  directory is created from the repository root rather than the working
  directory. `scripts/mwg.test.mjs` pins the environment, the installed-package
  resolution and the in-repository save path.

## Consequences

- Each script's header links this record and its test; widening a check or
  changing a blind spot takes a later record.
- Rules stay stated once, in `CONTRIBUTING.md`; this record owns the reasons the
  checks are narrow, not a second copy of the rules.
