# A repetition a helper performs is decided by a check

Date: 2026-11-30

Supersedes [0011](0011-an-oracle-runs-or-is-withdrawn.md) for the two sentences
that make the review a test file's only oracle, quoted under §What this
supersedes. 0011's other decisions stand, and the record is not edited.

Run 216's only hard standards finding was a test file: a case whose five-line
arrange block repeated the one at three other sites while the same change called
`addWallet` in another spec. Nothing mechanical could catch it. §4.11's
`check-duplication` leaves every test path alone, and §8.4 said the review was
the oracle for a test file's repetition — a repetition #478's ledger records at
the same rung seven times, run 216 the last of them.

0011 already named the remedy and its price: the alternative was rejected "for
its churn and not for its idea", and the reversal it named was "a check with a
test-scoped floor and a test-scoped budget", due "if a review passes a repeated
arrange block twice more". Seven passes are more than twice, so this record
takes that reversal.

## Decision

**`scripts/check-arrange-blocks.mjs` decides a repeated block a helper already
performs.** Its threshold is §8.4's: four or more consecutive non-blank lines,
compared after trimming and collapsing whitespace, at three or more sites. It
reads test files only — `*.test.*` and `*.spec.*` under `apps/` and `packages/`,
`apps/web/playwright/` among them — and a repeated run is judged whether it is
setup or an assertion. Production source, mocks, fixtures, the vendored
primitives and the helper modules stay outside it: `check-duplication`'s
carve-out is untouched.

**The steps are compared, not the lines.** A line naming a locator, or asserting
on one, is a step; every literal other than the locator's own first argument is
erased, so a block that passes `"Ledger"` where the helper takes `label` still
pairs. A same-file `const name = async (…) => {…}` call is read through once, so
a block written with the file's own helpers pairs with the helper that performs
those steps inline. The helper is an exported async function in a `*-helpers.ts`
module or under `apps/*/src/test/` or `packages/*/src/test/`, and a block
contributing fewer than three steps names none. A block of five or more steps
may leave one step unmatched, because a helper may do more than the block and
the block may assert what the helper does not — run 216's block performs
`add-source-dialog` visible where `addWallet` does not, and `addWallet` does
three steps the block does not.

**A helper-backed block the tree already carries is declared, and the numbers
are a ratchet.** The script names each block by its first four normalised lines
with the copies it holds — never a line number and never a path — so moving a
block, adding lines above it or reindenting it changes nothing, while a literal
argument stays part of its identity. A block no entry names is declared zero, so
a third copy fails; a declared block holding more copies than declared fails; a
declared block at or under its count writes no finding. Those numbers may only
go down, and the change that extracts one lowers its entry. `--counts` re-declares
the entry-less default so the check's own cases prove the ceiling against fixture
trees.

**A repetition no helper performs is not refused and not counted.** Creating the
helper is the half of §8.4 a script cannot propose, and "Prefer clarity over DRY"
is a reading of the test rather than a line. Whether a declared helper is the
right abstraction, whether a repaired test's existing block should be extracted,
and whether the repeated lines assert the right thing stay with the review too.

**The check needs no git base.** It reads the tree, not a diff, so `pnpm lint`
decides the same thing in CI's `checks` job on a checkout with no `fetch-depth`
as in a full local clone — a gate that cannot start is a gate people learn to
skip.

## What this supersedes, in writing

0011 §Decision states: "**The duplication carve-out is kept, and §8.4 names
`review` as the oracle for a test file.**" The carve-out is kept and
`check-duplication` still leaves every test path alone; the second half gives way
to this check for the shape it reads, and 0011's own test pinning that a
four-line guard a third time passes for the production check stands with it.

0011 §Consequences states: "A test file's repetition has no mechanical check and
no budget, so a review is the only thing that fails one." That sentence gives way
to this check and to the declared counts above; the rest of the bullet — the
finding's shape — is what the check now reads.

0011 §Consequences' reversal clause asked for "a check with a test-scoped floor
and a test-scoped budget". This is that check, taken because seven reviews have
passed a repeated arrange block since 0011 was written.

Nothing else in 0011 moves: lint still fails on a warning, `pnpm security` stays
weekly, `check-duplication`'s reach and its `MAX_BLOCKS` of 16 stand, and 0011 is
not edited.

## Consequences

- `pnpm lint` runs `pnpm check:arrange-blocks` beside `check-test-assertions` and
  `check:navigations`, and `pnpm test:scripts` pins the check's cases in
  `scripts/check-arrange-blocks.test.mjs`. A run of `node
  scripts/check-arrange-blocks.mjs` prints `arrange-blocks: checked 182 file(s),
  4 helper-backed block(s) at 3/3, 3/3, 4/4, 3/3 copies/declared` and exits zero.
- The four declared blocks are openable in the tree: run 216's wallet block at
  `apps/web/playwright/sources.spec.ts:243, 282, 324, 1000`, which
  `apps/web/playwright/ledger-helpers.ts:312`'s `addWallet` performs, and the
  three blocks the check pairs with
  `apps/web/playwright/ledger-helpers.ts:260`'s `importStatement`, whose first
  sites are `apps/web/playwright/sources.spec.ts:153, 439, 1041`. The wallet
  block's fourth copy is what a change now fails on instead of paying a review
  round for.
- `CONTRIBUTING.md` §4.11 names both checks, §8.4 states the boundary and the
  three shapes the review keeps, §9.1 records the new check beside the others,
  and `docs/agents/test-strategy.md` gives it a row with its blind spots.
- A change that adds a helper-backed copy fails at the count it reaches, and a
  change that extracts one lowers that block's declared number in the change —
  the `MAX_BLOCKS` discipline, applied per block.
- This record edits no accepted record: 0011's bytes stand, and the index row
  above is the reconciliation.
