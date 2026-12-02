# The implement stage runs the checks its slice could break

Date: 2026-12-02

#485 found that this repository's standard named no check the engine's implement
stage runs for its own slice. `CONTRIBUTING.md` named every gate `pnpm verify`
owns and left the stage with nothing but "a tree that compiles", while the engine
refuses to guess on the project's behalf (dark-factory's implement skill,
§Checks). The cost is paid inside the run: the gate that runs after the round is
the first reader of a failure the round could have seen, and each send-back is an
attempt that arrives with a signature and no tree.

## Decision

`CONTRIBUTING.md` §9.3 states what a round runs before it replies, and names for
each check what decides whether it ran:

- `pnpm lint` (§9.1), on every slice because it walks the whole tree and no
  path list names what its checks read, decided by the gate's own line;
- `pnpm typecheck` (§9.2), decided by the gate's own line;
- the unit specs that cover the files the slice changed, run with coverage off so
  the suites' 80% thresholds do not refuse a subset (§8.1), decided by a person
  reading the reply because no gate line says a subset ran;
- the Playwright spec of any slice changed under `apps/web` (§8.2), decided by a
  person reading the reply for the same reason: the integration gate runs the
  whole suite after the stage, so its line says nothing about the touched spec
  running inside the round;
- the reply naming those checks, decided by a person reading it and written
  `held by: —` because no check reads it.

What stays the verify's is everything that needs the whole tree or the whole
report: `pnpm build` (§3.2) and the full unit suite are `pnpm verify`'s, and the
full Playwright suite (§8.2) and the coverage artifact
`scripts/coverage-changed.mjs` reads (§8.5) are `scripts/factory-verify.sh`'s,
which `pnpm verify` does not run. Running the touched specs replaces none of
them; it means the round has already answered the failure they would otherwise
be the first to report.

A gate red for a reason the change cannot fix — a broken base, a missing tool, a
design that does not decide — is not repaired by another round. The work stops
for a person at the stage's blocker, and that is this repository's rule about
when a check is not the answer, not a restatement of the engine's protocol.

## What this is not

No gate changes. `factory.toml`'s `[commands] verify` is untouched, no selector
is wired anywhere, and [0019](0019-the-measure-refuses-a-test-selector.md)'s
refusal of a change-scoped selector stands: the round's subset run is a check it
performs, never an oracle a gate reads instead of the full suite.
`docs/agents/test-strategy.md` gains one sentence pointing at §9.3, and its table
of oracles gains no implement row, because that table is oracle-to-blind-spot,
not stage-to-work.

The observation of a later run obeying the rule is out of scope. No artifact in
the tree can carry it at delivery time, so the rule states its own oracle and
promises no evidence it cannot show.

## Consequences

- `CONTRIBUTING.md` §9.3 is the boundary. The rows the gate decides — lint and
  typecheck — are read off its own `PASS`/`FAIL` line, and a round that runs
  neither the unit subset nor the touched Playwright spec is judged against it
  by a person reading the reply, because no gate line says either ran inside the
  round; the reply itself is `held by: —`.
- The commands it names are the tree's: `pnpm lint`, `pnpm typecheck` and
  `pnpm test:unit` are `package.json`'s scripts; the unit subset is
  `pnpm --filter <workspace> exec vitest run <spec> --coverage.enabled=false`
  against the three `vitest.config` files that enable coverage; and the browser
  run is `PLAYWRIGHT_PORT=<port> pnpm --filter @zk-sats/web exec playwright test
  playwright/<spec>`, written relative to `apps/web/playwright.config.ts`'s
  `testDir`.
- `scripts/factory-verify.sh` still runs the whole oracle after the stage, and
  its `PASS`/`FAIL` lines remain what the review and the run read.
