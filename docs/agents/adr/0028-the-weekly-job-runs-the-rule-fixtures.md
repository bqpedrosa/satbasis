# ADR-0028: The weekly job runs the rule fixtures

- Status: Accepted
- Date: 2026-12-09
- Issues: #521, #549
- Reads: `.github/workflows/security.yml`, `scripts/semgrep-rule-fixtures.mjs`, `scripts/security.mjs`, `scripts/lib/security-tools.mjs`, `CONTRIBUTING.md` §9.4, [ADR-0027](0027-a-fixture-proves-each-semgrep-rule-still-fires.md)
- Answers: ADR-0027 §Decision's "The weekly job is out of scope" bullet, and its §Context's "the weekly gap is #549"
- Supersedes: ADR-0027 §Decision's "The weekly job is out of scope" bullet, §Context's "`.github/` stays byte-unchanged; the weekly gap is #549" sentence, §Consequences' `Reversal`, and §Consequences' first evidence bullet's summary line (`PASS semgrep rule fixtures: 6 rules, 12 fixtures, 0 failed`, which the pass now rewords)

## Context

ADR-0027 built the fixture pass — one seeded violating and one seeded clean
snippet per rule, copied into a temporary tree and scanned — and left the weekly
job out of scope on purpose, because the choice had been put to a person and
answered "local only". That decision left the defect it was filed against half
closed: a rule that stops firing after it lands is caught by nothing, since the
weekly `semgrep` job scans the tree and a scan that never had a matching line
reads exactly like a rule that fires. The pass was reachable only by a person
typing `pnpm security`.

The ticket's own preference — run the pass inside the image that already carries
the pinned engine — is not followable as written. `semgrep/semgrep:1.177.0` is
`alpine:3.23` plus `python3 py3-pip git git-lfs openssh bash jq curl` and the
semgrep wheel, read from the registry's image config; it carries no Node, and
the pass is a Node script. Its config declares no entrypoint and
`WorkingDir=/src`, so `docker run … image semgrep …`, the shape the `semgrep`
job already uses, is the only way to reach it.

Two pins named the engine before this change and nothing compared them: the
workflow's `semgrep/semgrep:1.177.0` tag and `SEMGREP_INSTALL_HINT`'s
`pip install --user semgrep==1.177.0`. A bump that moved one and not the other
would make CI prove the rules under an engine the scan does not enforce.

`gh workflow list --all` reads `Security active`, so a job merged here does run,
and enabling the workflow stays a repository setting rather than part of this
change.

## Decision

- **`security.yml` gains a fourth job.** `rules` is named `Rule fixtures`, runs
  on `ubuntu-latest` with its own `timeout-minutes: 15`, and inherits the file's
  two triggers — `workflow_dispatch` and the Monday `0 4 * * 1` cron. No
  `pull_request` trigger is added: the three jobs it joins are weekly for the
  reason the file's header gives, and a pass at the gate would need a binary the
  harness does not guarantee (ADR-0011).
- **One pin, read by both jobs.** A workflow-level `env: SEMGREP_VERSION:
  "1.177.0"` is the only spelling in the CI path: the scan step runs
  `"semgrep/semgrep:${SEMGREP_VERSION}"` and the fixture job installs
  `"semgrep==${SEMGREP_VERSION}"`, so a bump that moves one and not the other is
  not representable in the tree.
- **The job installs the pin and proves the install is the pin.** `python3 -m
  venv "$RUNNER_TEMP/semgrep"`, `pip install --quiet
  "semgrep==${SEMGREP_VERSION}"`, the venv's `bin` appended to
  `$GITHUB_PATH`, then a step that reads `semgrep --version`, echoes it and
  fails the job with one `::error::` naming both values when it is not
  `SEMGREP_VERSION`. A cached or half-resolved install cannot silently prove the
  rules under another engine.
- **The job supplies its own runtime and nothing else.** Node comes from
  `actions/setup-node@v7` reading `.nvmrc`, the file the composite setup action
  guards against `engines.node`; pnpm is not installed and
  `pnpm install --frozen-lockfile` is not run, because the pass is Node stdlib
  and imports nothing from the workspace. `permissions: contents: read` stays at
  the workflow level, no credential is read, and each job keeps its own
  `timeout-minutes`.
- **The pass's failure modes and verdict do not move.** The rules and fixtures
  stay #521's; `EXPECTED_FINDINGS`, the `check_id` suffix match, the declared
  path's presence in `paths.scanned`, the temporary root and its removal, and
  the exit codes are ADR-0027's. What changes is that a red pass now fails a
  scheduled job rather than a person's terminal.
- **The summary line says what the run exercised.** The pass prints
  `PASS semgrep rule fixtures: 6 rules, 6 violating fixtures, 6 clean fixtures,
  0 failed`, counting the results of each half it checked, so a green run says
  what it proved and a red one still says how many it checked. The counts come
  from the pass's own results, not a step in the workflow recomputing them, and
  the per-fixture lines do not move.
- **Every sentence that said otherwise moves with it.** The workflow's header
  stops claiming every job is sub-minute and states the fixture job's cost; the
  pass's header and `scripts/security.mjs`'s header say it is a step of
  `pnpm security` and of the weekly job while still saying it is outside
  `pnpm verify`, `pnpm lint` and `pnpm test:scripts`; `CONTRIBUTING.md` §9.4
  states that the weekly job runs it under the pinned version.
- **`SEMGREP_INSTALL_HINT` stays a local hint.** No CI step reads it, so a bump
  that misses it cannot make CI's proof false.
- **Rejected: a `FROM semgrep/semgrep:<pin>` image with `apk add nodejs`.** It
  would honour the ticket's preference more literally, and adds a Node the tree
  does not pin, against the runtime `.nvmrc` names.
- **Rejected: a `docker`-exec shim on `$RUNNER_TEMP/bin`.** It cannot be
  executed before this lands — this host has no docker daemon — and it would
  need the host's temporary root mounted at the same path, so the scan still
  lists each fixture's declared path in `paths.scanned`.

## Consequences

Evidence a checkout carries:

- The `rules` job in `.github/workflows/security.yml` reads as §Decision above:
  `SEMGREP_VERSION`, the two derivations, the `--version` assertion, Node from
  `.nvmrc` and the pass as the last step.
- `pnpm security:rules` under the pinned engine prints one line per fixture —
  `PASS <rule id> <half> <path> → 0|1 finding` — and the summary
  `PASS semgrep rule fixtures: 6 rules, 6 violating fixtures, 6 clean fixtures,
  0 failed`, exiting 0. The twelve per-fixture lines are unchanged from
  ADR-0027's.
- A rule broken the way #513's was — `- pattern-not: process.env` beside
  `- pattern: process.env` under `zk-sats.no-raw-process-env` in
  `.semgrep/rules/zk-sats-boundaries.yaml` — under `semgrep --version` reading
  `1.177.0` prints
  `FAIL zk-sats.no-raw-process-env violating <path> → 0 finding(s), expected 1`,
  where `<path>` is the destination
  `.semgrep/fixtures/zk-sats.no-raw-process-env/violating.txt` declares inside
  the pass's temporary tree, over the summary
  `FAIL semgrep rule fixtures: 6 rules, 6 violating fixtures, 6 clean fixtures, 1 failed`
  and exits 1. Restoring the rule prints the green summary and exits 0; the
  `.semgrep/` diff is empty. No run of the job can exist before the job lands,
  so a reader reproduces both by running `pnpm security:rules` with that
  `pattern-not` in place and without it.
- `gh workflow list --all` reads `Security active` and
  `gh run list --workflow=security.yml` lists the workflow's runs; the first run
  of the new job is the `workflow_dispatch` after this lands, which is the one
  observation a checkout cannot make for itself.
- `CONTRIBUTING.md` §9.4 states the weekly job, and both scripts' headers agree
  with it.

What this change cannot see:

- **The public packs.** `p/typescript`, `p/react` and `p/secrets` get no
  fixture, so a vendor rule that dies is not caught here — ADR-0027's limit,
  unchanged.
- **The YAML wiring itself.** No check in this tree parses a workflow; the
  scheduled run after landing is what reads it, and the fallback if it reds is
  the `docker`-exec shim over the same one `env` value, recorded by a later
  record.
- **The runner's `python3`.** It is unpinned, and the wheel set covers CPython
  3.10–3.14 (3.12 on `ubuntu-latest`), so a future interpreter is a loud install
  failure rather than a silent false green.
- **The pin's other spellings.** `SEMGREP_INSTALL_HINT` and
  `scripts/security.mjs`'s header each name `1.177.0` locally; no CI step reads
  either, so a bump that misses them leaves the tree's prose stale and CI's
  proof sound.

Reversal: if a scheduled reader that cannot run under the pin returns the pass
to local-only — the runner cannot install the wheel set, or the `--version`
assertion cannot hold — the job comes out of the workflow, `CONTRIBUTING.md`
§9.4 states the gap again, and this record is superseded.
