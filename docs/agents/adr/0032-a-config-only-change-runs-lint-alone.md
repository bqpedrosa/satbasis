# ADR-0032: A config-only change runs lint alone

- Status: Accepted
- Date: 2026-12-19
- Supersedes: [0029](0029-docs-only-changes-run-lint-alone.md) for its path rule only
- Reads: `scripts/lint-only-change.mjs`, `scripts/factory-verify.sh`,
  `.github/workflows/ci.yml`

## Context

PR #721 changed only `factory.toml` (it added `[security] label = "security"`).
`scripts/docs-only-change.mjs` classified a change as lint-only only when
every changed path ended `.md`, so #721 was not docs-only: the Checks job ran
the full `pnpm verify` and the Integration job installed Playwright and ran
the scenario suite. None of typecheck, unit tests, build or Playwright reads
`factory.toml`; the only checks that do are `check:standards-window` and
`check:standards-oracles`, both inside `pnpm lint`.

## Decision

- **One definition, in a tested module.** `scripts/lint-only-change.mjs`
  exports `isLintOnlyChange`: a changed-path list is lint-only when it is
  non-empty and every path is either markdown (`endsWith(".md")`) or exactly
  `factory.toml` (root path only; other `.toml` files, such as
  `apps/web/Cargo.toml`, and non-root paths such as `config/factory.toml` do
  not count). Its CLI — paths as arguments, or as a newline-separated listing
  on stdin — prints nothing and exits 0 for lint-only, 1 otherwise.
  `scripts/lint-only-change.test.mjs`, run by `pnpm test:scripts`, pins the
  cases: markdown-only true; `factory.toml` alone and with markdown true;
  `factory.toml` with source false; other TOML and non-root paths false; any
  source, JSON, lockfile, workflow or script path false; empty and
  undeterminable lists false; CLI exit codes for the same shapes.
- **Both consumers read the renamed module.** `scripts/factory-verify.sh`
  calls `is_lint_only_change` over the committed diff against its
  merge-base with `origin/master` unioned with the uncommitted diff against
  HEAD, and `.github/workflows/ci.yml`'s Checks and Integration jobs classify
  the pull request's base..head diff through the same module, writing and
  reading the `lint_only` step output. On a lint-only delivery or pull
  request, lint alone runs (Checks runs `pnpm lint` and skips `Verify` and
  `Build`; Integration skips its Playwright cache, setup and run steps). No
  `paths:` filters are added: classification stays over the base..head diff.
- **Skipping the full sequence is safe for this class.** Typecheck, unit
  tests, build and the Playwright scenario suite never read `factory.toml`;
  the two checks that do — `check:standards-window` and
  `check:standards-oracles` — are inside `pnpm lint`, which stays.
- **The rule stays fail-safe toward running gates.** A changed set that
  cannot be determined — no base ref, a failed diff, an empty listing — is
  not lint-only in both consumers, so the full sequence runs. No failure mode
  of the classification spends less verification, only more.
- **Everything else in ADR-0029 stands.** One tested module shared by both
  consumers, fail-safe toward running, lint always staying, the scope in
  `scripts/factory-verify.sh` and both pull-request CI jobs, and the rejection
  of finer test scoping are unchanged. This record supersedes only ADR-0029's
  path rule (markdown only) and the module/function names that stated it.

## Consequences

Evidence a checkout carries:

- `node --test scripts/lint-only-change.test.mjs` passes with the cases above.
- `node scripts/lint-only-change.mjs factory.toml` exits 0;
  `node scripts/lint-only-change.mjs factory.toml docs/agents/adr/README.md`
  exits 0; `printf 'factory.toml\napps/web/src/app/page.tsx\n' | node
  scripts/lint-only-change.mjs` exits 1; an empty stdin exits 1.
- `pnpm lint` passes (it carries `pnpm test:scripts`, which runs the renamed
  test and the script checks) and `bash -n scripts/factory-verify.sh` is
  clean.
- `rg 'docs-only-change|isDocsOnlyChange'` finds no reference in tracked
  code paths (scripts, workflows, package.json) outside the accepted ADR-0029
  record; this record and the index mention the old names historically.

What this change cannot see:

- **Untracked files in a factory worktree.** The changed set is the committed
  diff unioned with the tracked uncommitted diff against HEAD; an untracked
  source file beside a committed `factory.toml` change is invisible to the
  classification, as ADR-0029 recorded. The delivery machinery commits a run's
  work before verify reads it.
- **Paths git quotes.** A quoted path does not end `.md` and is not
  `factory.toml`, so it reads as not lint-only and the full sequence runs —
  the fail-safe direction, at the cost of the saving, never of a gate.
- **The workflow wiring itself.** No check in this tree parses a workflow;
  the first lint-only pull request after this lands is what reads the new
  conditions on a runner, and the fallback if it reds is the unconditional
  steps, recorded by a later record.

Reversal: if a `factory.toml`-only change is ever shown to break a gate this
record skips — typecheck, build, unit or integration — the accepted path list
narrows back to markdown alone and this record is superseded.
