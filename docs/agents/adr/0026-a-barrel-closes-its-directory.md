# ADR-0026: A barrel closes its directory

- Status: Accepted
- Date: 2026-12-09
- Issues: #544
- Reads: `scripts/check-boundaries.mjs`, `scripts/check-boundaries.test.mjs`,
  `apps/api/src/features/chain/index.ts`, `apps/api/scripts/probe-chain.ts`,
  `apps/web/src/lib/index.ts`, `apps/web/src/lib/chain/chain-query.adapter.ts`

`CONTRIBUTING.md` §4.8 bullet 1 states the rule without an allowance: "A module
exposes its public surface through an `index.ts` barrel, and consumers import
from it … rather than an internal path", and §9.1 says the same of the gate:
"production code takes its symbols from the barrel and may use a module's own
path only for a `"use client"` module (§4.8)". The gate did not refuse that
shape. Its production branch took the barrel's exported names and skipped the
finding when none of them appeared in the import clause, so a symbol the barrel
happened not to publish bought the internal path.

Two consumers held the shape, both reaching past a barrel that would publish
them: `apps/api/scripts/probe-chain.ts` took `createChainPort` from
`../src/features/chain/chain.port` while its sibling specifier already took
`createChainConfig` from `../src/features/chain`, and
`apps/web/src/lib/chain/chain-query.adapter.ts` took `ApiError` from
`../api-client` while it took `apiClient` and `unwrapApi` from `@/lib`.

The literal reading of §4.8 bullet 1 is therefore the one this record takes:
either the barrel publishes the symbol and the internal path is refused, or the
allowance is written into the standard. #544's `Decisions taken` (2026-12-08)
took the first, and this record is the decision the check follows.

## Decision

**An internal path beside an `index.ts` is refused whatever that barrel
publishes.** The production branch of `scripts/check-boundaries.mjs` no longer
reads the barrel's exported names, so an alias (`@/lib/api-client`) or a
relative traversal that leaves its directory (`../api-client`) reports the
barrel alias it should have used. The reported subject keeps its old shape: the
imported names, or `this module` where the clause names none.

**The three exits the branch already had stay, and they are the whole of the
allowance.** A target directory with no `index.ts` keeps its own path legal,
because §4.8 makes the barrel the surface only where one exists. A sibling
specifier (`./chain.config`) is not the predicate's subject, because §4.8's
sibling bullet requires it relative to keep the barrel acyclic. A `"use client"`
target keeps its own path, because §4.8's own bullet sends it there and a barrel
must not re-export it. Nothing else is exempt.

**Production code only.** The test branch's rule is unchanged: a test takes
every barrel-exposed symbol from the barrel and keeps an internal path for one
the barrel withholds, as §8.4 *Imports* states. This record narrows no test's
allowance and widens none.

**The two consumers are repaired here rather than filed.** `AGENTS.md`'s
*Where a fix goes* fixes a gap the change finds in that change, and a widened
whole-tree gate that lands on a tree it reds is not a change that lands at all.
`apps/api/src/features/chain/index.ts` publishes `createChainPort` beside
`createChainConfig`, `apps/api/scripts/probe-chain.ts` imports both from that
one specifier, `apps/web/src/lib/index.ts` adds `ApiError` to the line that
already re-exports `apiClient` and `unwrapApi` from `./api-client`, and
`apps/web/src/lib/chain/chain-query.adapter.ts` imports all three from `@/lib`.
No module edge enters either barrel that was not already there.

## Why the standard was not amended instead

The alternative #544 recorded was to add a withheld-symbol allowance to §4.8
bullet 1 and to §9.1's barrel sentence — to bring the standard to the check.
That writes an exception into a rule whose value is that it has none: a barrel
withheld `createChainPort` only because nobody had published it yet, and an
allowance would let every such omission stay a local decision. The ticket's
`Decisions taken` rejected the alternative, and §4.8 bullet 1 and §9.1's
sentence keep their strict wording.

This is also not `#532`'s repair turned around. `#532` found prose promising more
than a check applies and narrowed the prose to the check's reach; here the check
promised less than the prose states, and the check is widened to it. One is
prose following a check, the other is a check following §4.8's own words.

## What this is not

No new gate. `pnpm lint` already runs `scripts/check-boundaries.mjs`, no new
file enters `scripts/`, and no `biome.json`, `knip.jsonc` or `factory.toml` entry
moves. The sibling and no-barrel allowances are untouched, the test branch is
untouched, and the walk still covers the roots it covered
(`apps/web/src`, `apps/api/src`, `apps/api/scripts`).

`#532`'s companion change names the four path classes
`scripts/check-arrange-blocks.mjs` skips in §4.11, §8.4 *Helpers*, §9.1, the
test-strategy row, the check's header and its pinned case title. It moves prose
only and takes no decision here.

## Consequences

- `node scripts/check-boundaries.mjs` prints
  `boundaries: checked 373 file(s), no violations` on a clean checkout, and
  `pnpm lint` carries it.
- The case titled "allows an internal path the barrel withholds and a directory
  with no barrel" was the allowance stated as an expectation, and it is
  reversed. `scripts/check-boundaries.test.mjs` now pins the three exits
  separately: "refuses an internal path whose barrel withholds the symbol"
  (`:206`) asserts status 1 with §4.8, the file, the symbol and the barrel alias,
  "keeps a directory with no barrel legal" (`:223`) asserts status 0, and "keeps
  a use client module's own path legal" (`:235`) asserts status 0 for a branch no
  case pinned before. "leaves a same-directory specifier alone in apps/api"
  (`:248`) and "refuses a nameless internal path as this module" (`:258`) keep
  passing unchanged.
- The two repaired consumers are openable in the tree:
  `apps/api/src/features/chain/index.ts`'s `createChainPort` export with
  `apps/api/scripts/probe-chain.ts`'s single `../src/features/chain` import, and
  `apps/web/src/lib/index.ts`'s `ApiError` re-export with
  `apps/web/src/lib/chain/chain-query.adapter.ts`'s `@/lib` import. The commands
  a fresh checkout runs on them are `pnpm typecheck` and
  `pnpm --filter @zk-sats/web exec vitest run src/lib/chain/chain-query.adapter.test.ts --coverage.enabled=false`,
  which reports 25 passed.
- `CONTRIBUTING.md` §4.8 bullet 1 and §9.1's barrel sentence are unchanged, and
  the check's own header already reads "production code takes symbols from the
  barrel (own path only for `"use client"`)", which is the rule this record
  makes true of the code.
- This record edits no accepted record: no existing record file under
  `docs/design/adr/` or `docs/agents/adr/` moves, and the row added to
  `docs/agents/adr/README.md` is the index reconciliation the log's own README
  states rather than an edit to a record.
