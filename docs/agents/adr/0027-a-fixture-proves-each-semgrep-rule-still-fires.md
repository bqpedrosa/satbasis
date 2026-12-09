# ADR-0027: A fixture proves each semgrep rule still fires

- Status: Accepted
- Date: 2026-12-08
- Issues: #521, #549
- Reads: `CONTRIBUTING.md` §9.4, [ADR-0011](0011-an-oracle-runs-or-is-withdrawn.md), `scripts/security.mjs`, `scripts/semgrep-rule-fixtures.mjs`, `scripts/lib/security-tools.mjs`, `.semgrep/rules/`, `.semgrep/fixtures/`, `package.json`
- Answers: #521's acceptance criteria as reconciled to answer A; ADR-0011's "a rule whose check is absent reads exactly like a rule that passes"
- Supersedes: none

## Context

`.semgrep/rules/zk-sats-boundaries.yaml` carried `zk-sats.type-only-api-import-in-web`
for as long as it existed, and the rule fired on nothing — a `pattern-not`
suppressed its own positives, which a reader could not see and no run reported.
Seeded violations measured while #521 was filed fired findings for four of the
six remaining rules, so the file was not uniformly dead; one rule was, for a
semantic reason. Reading a rule does not tell you whether it fires, and neither
does a scan that never had a matching line.

`CONTRIBUTING.md` §9.4 keeps semgrep outside every gate: it is a binary the
harness does not guarantee, and a gate that cannot start is a gate people learn
to skip (ADR-0011). So the pass that proves a rule fires cannot be a `pnpm lint`
member or a `pnpm test:scripts` entry, and a `.test.mjs` pinned there would put
the same binary back in the gate under another name. Nor could seeded violations
sit in the tree as source: three of the six rules carry no `paths` at all, so a
`.ts` snippet asserting a violating line would turn the repo-wide scan and
`pnpm lint` red wherever it sat.

The choice the pass left open was put to a person — join
`.github/workflows/security.yml` so the weekly job proves it, or keep the pass
local and state the gap — and the answer was **A: local only**, recorded on
[#521](https://github.com/bqpedrosa/zk-sats/issues/521). `.github/` stays
byte-unchanged; the weekly gap is [#549](https://github.com/bqpedrosa/zk-sats/issues/549),
blocked by #521.

## Decision

- **The pass is a fourth step of `scripts/security.mjs`.** `pnpm security` runs
  the audit, the semgrep scan and the secret scan exactly as before, then
  `node scripts/semgrep-rule-fixtures.mjs`, and still exits on the first
  non-zero status. `pnpm security:rules` runs the pass alone. It is invoked by
  neither `pnpm lint`, `pnpm test:scripts` nor `scripts/factory-verify.sh`, so
  no gate waits on a binary the harness does not guarantee.
- **The rule set is read, never written.** `readdirSync(".semgrep/rules")` over
  the files the directory holds, each file's `- id:` lines. A file that yields
  no id, two files that yield one id, a directory that cannot be read and a
  directory that holds no file each fail the run; a written list of six would be
  the defect the pass exists to prevent.
- **The fixture set is compared both ways.** `.semgrep/fixtures/<rule id>/`
  holds `violating.txt` and `clean.txt`. A rule with no directory, a directory
  naming no rule id, and a directory missing either half each fail naming the
  rule and what is missing, so a rule cannot land unexercised and a fixture
  cannot outlive its rule.
- **Fixtures are data, not source.** A `.txt` snippet's first line is
  `// semgrep-fixture: <repo-relative path>` and the remainder is the snippet.
  The runner writes it into a fresh `mkdtemp` root at the declared path, refuses
  an absolute path or one carrying `..`, and scans that root once. A `.txt` maps
  to no language semgrep matches, so the repo-wide scan, which lists the
  fixtures among its targets, reports no finding in one, and no workspace
  `tsconfig.json`, `biome.json` or `knip.jsonc` line
  changes; the root is removed in a `finally`, so a run leaves nothing in the
  repository and two concurrent runs share no root.
- **The verdict is the JSON result list.** A fixture's findings are
  `results.filter(result => result.check_id === id || result.check_id.endsWith("." + id))`
  at the declared path — suffix-matched because the engine namespaces a config
  directory's rules as `semgrep.rules.zk-sats.<id>`, and filtered by path so
  another rule's result is never counted. A violating fixture owes exactly one
  result and a clean one none. `--error` is not passed: an exit status cannot
  tell one finding from two, and two of the six rules are `severity: WARNING`.
- **A scan that did not run is a failure.** A spawn error, a stdout that is not
  JSON, a non-empty `errors[]`, a non-zero status, and a declared path the scan
  does not list in `paths.scanned` each fail the run printing what is wrong —
  never "zero findings", and never a clean half proved by a file semgrep did
  not read. Where semgrep is not on `PATH` the pass exits 1 naming
  `pip install --user semgrep==1.177.0` and prints no pass.
- **The engine is resolved once.** `augmentPath()` and that install hint move
  from `scripts/security.mjs` to `scripts/lib/security-tools.mjs`, which both
  scripts import, so the pass finds the engine exactly as the scan step does.
- **The weekly job is out of scope.** `.github/workflows/security.yml`'s pinned
  image scans the tree and does not run the fixtures; §9.4 says so and names
  #549 as that gap.

## Consequences

Evidence a checkout carries:

- `pnpm security:rules` prints one line per fixture —
  `PASS <rule id> <half> <path> → 0|1 finding` — and a summary
  `PASS semgrep rule fixtures: 6 rules, 12 fixtures, 0 failed`, so a green run
  of six rules reads differently from one that proved nothing.
- `pnpm security` reaches that step after the three scans, whose commands and
  order did not move.
- A rule broken the way #513's was — `pattern-not: process.env` beside
  `pattern: process.env` in `.semgrep/rules/zk-sats-boundaries.yaml` — prints
  `FAIL zk-sats.no-raw-process-env violating <path> → 0 finding(s), expected 1`
  and exits 1. Removing `.semgrep/fixtures/zk-sats.no-secret-in-log/clean.txt`
  prints `FAIL rule zk-sats.no-secret-in-log is missing its clean fixture (…)`
  and exits 1. A fixture directory naming no rule prints
  `FAIL fixture directory .semgrep/fixtures/<dir> names no rule id in .semgrep/rules`
  and exits 1, and a clean half declared at a path the scan does not read prints
  `FAIL zk-sats.no-secret-in-log clean <path> → semgrep did not scan the declared path`
  and exits 1. `<path>` is the destination a fixture's first line declares, which
  the runner writes into a temporary root and which is no file of this tree, so
  the line spells the fixture's own path rather than a document a reader opens.
  Each fault is restored by editing the file back.
- With every fixture at rest and tracked, the repo-wide
  `semgrep scan --error --metrics=off --config p/typescript --config p/react --config p/secrets --config ./.semgrep/rules`
  reports 0 findings and an empty `errors[]` over 831 scanned paths and exits 0.
  Its `paths.scanned` does name every `.semgrep/fixtures/**/*.txt`, both
  `.semgrep/rules/*.yaml` and `.semgrepignore`; none of them carries a finding,
  because a `.txt` parses to no language a rule runs over. `pnpm lint` and
  `pnpm typecheck` are green. `gitleaks dir .semgrep/fixtures`
  reports no leaks: every snippet names a field or a variable and no fixture
  carries a credential value (`CONTRIBUTING.md` §8.4).

What the pass cannot see, and the review keeps:

- **Whether a snippet is plausible code.** A snippet written to satisfy one
  pattern proves the rule's syntax, not that it fires on the source the rule was
  written for; the review reads each pair against the rule's message.
- **Whether a clean fixture proves the pattern's negative or a `paths` filter.**
  For `dexie-only-in-storage-adapter` those are different claims, and only the
  review can hold both.
- **Whether a declared path is one a real caller would use.** The marker is the
  fixture author's claim; the runner only proves the rule agrees with it.
- **The public packs.** `p/typescript`, `p/react` and `p/secrets` are
  registry-maintained and get no fixture, so a vendor rule that dies is not
  caught here.
- **Whether a rule fires on the tree's own source.** A seeded violation is one
  snippet, not the code that ships.
- **A snippet the engine parses permissively.** Measured on 1.188.0,
  `export const = ;` is listed in `paths.scanned` and yields no result rather
  than an `errors[]` entry, so a *clean* half written as invalid code passes
  without proving the pattern's negative; a violating half still fails as
  `0 finding(s), expected 1`. `paths.scanned` closes the half where a file is
  never read, not the half where it is read as nothing.

Reversal: if semgrep joins the binaries the harness guarantees and #549 runs the
pass in the weekly job, the step moves into the workflow and this record is
superseded.
