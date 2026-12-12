# ADR-0031: The stale clauses in 0021 and 0027 are superseded

- Status: Accepted
- Date: 2026-12-12
- Issues: #555
- Reads: [ADR-0021](0021-a-repetition-a-helper-performs-is-decided-by-a-check.md),
  [ADR-0027](0027-a-fixture-proves-each-semgrep-rule-still-fires.md),
  [ADR-0028](0028-the-weekly-job-runs-the-rule-fixtures.md),
  `scripts/check-arrange-blocks.mjs`, `scripts/check-arrange-blocks.test.mjs`,
  `CONTRIBUTING.md` §4.11, §8.4 and §9.4,
  `.semgrep/fixtures/zk-sats.no-secret-in-response/violating.txt`,
  `.semgrep/fixtures/zk-sats.no-secret-in-response/clean.txt`,
  `apps/api/src/features/health/health.route.ts`,
  `.github/workflows/security.yml`
- Supersedes:
  - ADR-0021 §Decision's exclusion clause — "Production source, mocks,
    fixtures, the vendored primitives and the helper modules stay outside
    it" — insofar as it omits a path class. The threshold, step comparison,
    declared-count ratchet and review remainder in ADR-0021 stand, and no
    accepted record is edited.
  - ADR-0027 §Consequences' evidence clause at
    `docs/agents/adr/0027-a-fixture-proves-each-semgrep-rule-still-fires.md:103-105` — "which is no
    file of this tree, so the line spells the fixture's own path rather than
    a document a reader opens" — in its universal form. ADR-0027's §Decision
    stands, and the clauses ADR-0028 already superseded stay superseded by
    ADR-0028.

## Context

Two clauses in accepted records state, as universals, things the tree already
shows to be otherwise. A stale sentence inside an accepted record is not a
reason to edit it (`docs/agents/adr/README.md`): a later record supersedes it
by name, and the index row is annotated to the clause it displaces.

ADR-0021 §Decision excludes "Production source, mocks, fixtures, the vendored
primitives and the helper modules" from `scripts/check-arrange-blocks.mjs`.
Its list of the path classes the check skips omits one class the check skips
today, so a reader of the log is told a shorter exclusion list than the
check, the standard and the check's own test all state.

ADR-0027 §Consequences says of a declared fixture path that it "is no file of
this tree". Its universal form is falsified by the fixtures themselves: a
declared path may name a real tracked file, so the line a verdict prints can
spell a path a reader can open in the checkout, even though the snippet the
runner scanned sat in a temporary root and is not that file's contents.

The index row for ADR-0027 also still reads as it was written before
ADR-0028 superseded its weekly-job clauses by name. The annotation appended
to that row records ADR-0028's supersession for that clause, so the row no
longer reads as current on a gap `security.yml`'s `Rule fixtures` job closed.

## Decision

- **ADR-0021's exclusion clause is displaced insofar as it omits a class.**
  `src/test/` is the fourth path class `NOT_JUDGED` skips, beside `mocks/`,
  `fixtures/` and `components/ui/` (`scripts/check-arrange-blocks.mjs:42`).
  A test file under a `src/test/` path is outside the check's walk and its
  repetition stays the review's, as `CONTRIBUTING.md` §4.11 and §8.4 state
  and as the `NOT_JUDGED` case in `scripts/check-arrange-blocks.test.mjs`
  holds (a test file placed under a `src/test/` path in its skipped
  temporary tree → `checked 0 file(s)`). ADR-0021's
  threshold, step comparison, declared-count ratchet and review remainder
  stand unchanged; production source and helper modules remain outside the
  check for the reasons ADR-0021 and §4.11 state.
- **ADR-0027 §Consequences' evidence clause is displaced in its universal
  form.** A fixture's declared path is the temporary-root destination the
  runner writes the snippet at and the path the verdict line spells. It may
  name a real tracked file: both halves of `zk-sats.no-secret-in-response`
  declare `apps/api/src/features/health/health.route.ts`, a tracked route
  file. The marker is the fixture author's plausibility claim about that
  path, not a guarantee that the path is absent from the tree or that the
  snippet is that file's contents. ADR-0027's §Decision — the fixture pass,
  its place outside the gates and its fail-closed verdicts — stands, and the
  clauses ADR-0028 already superseded stay superseded by ADR-0028.
- **No accepted record is edited.** Each displacement is clause-scoped in
  this record, following ADR-0028's precedent for ADR-0027's weekly-job
  clauses. The index in `docs/agents/adr/README.md` is annotated per clause:
  the 0021 row for its exclusion clause here, the 0027 row for its
  weekly-job clause by ADR-0028 and for its §Consequences evidence clause
  here.

## Consequences

Evidence a checkout carries:

- `scripts/check-arrange-blocks.mjs:42` declares
  `NOT_JUDGED = /\/mocks\/|\/fixtures\/|\/components\/ui\/|\/src\/test\//`,
  and the case at `scripts/check-arrange-blocks.test.mjs:222` ("does not
  judge production source or the path classes `NOT_JUDGED` skips") puts
  a test file under a `src/test/` path in the skipped tree and asserts
  `checked 0 file(s)`.
- `CONTRIBUTING.md` §4.11 enumerates the same four `NOT_JUDGED` classes and
  leaves their repetition to the review; §8.4 states the same boundary.
- The first line of both `.semgrep/fixtures/zk-sats.no-secret-in-response/violating.txt`
  and `.semgrep/fixtures/zk-sats.no-secret-in-response/clean.txt` is
  `// semgrep-fixture: apps/api/src/features/health/health.route.ts`, and
  `apps/api/src/features/health/health.route.ts` is a tracked file in the
  tree.
- `.github/workflows/security.yml`'s `Rule fixtures` job runs the fixture
  pass weekly under the pinned engine version, as ADR-0028 decided and
  `CONTRIBUTING.md` §9.4 states; the index annotation on the 0027 row
  records that supersession for its weekly-job clause.

What stands: ADR-0021's threshold, step comparison, declared-count ratchet
and review remainder; ADR-0027's §Decision and fail-closed verdicts; and
ADR-0028's supersession of ADR-0027's weekly-job clauses. No script,
fixture, rule, workflow or standard text changes, and no behaviour changes.
