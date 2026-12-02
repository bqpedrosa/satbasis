# Agent decision records

Short, dated, append-only records of decisions about how work is produced and
judged in this repository. The rule is the same as the design records in
[`../../design/adr/`](../../design/adr/README.md): a record is not edited after
it is accepted, and a later decision supersedes it with a new record that names
it. A stale sentence inside an accepted record is not a reason to edit it —
that is what the superseding record is for.

These records are **not** part of the reviewer's design context
([dark-factory ADR-0004](https://github.com/bqpedrosa/dark-factory/blob/master/docs/adr/0004-the-engine-assembles-the-design-context.md)),
so nothing here is a standards source for the Standards axis, and the rule above
is a judgement call in review rather than a `Hard` finding.

| ADR | Decision |
| --- | --- |
| [0001](0001-review-runs-attended-on-a-worker.md) | The review runs attended, on a worker |
| [0002](0002-agent-is-a-role.md) | Agent is a role, not an execution |
| [0003](0003-consolidated-pull-request-checks.md) | Pull-request checks are consolidated, and the heavy passes run weekly — superseded by [0064](../../design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md) for its push-trigger consequence and the broken-merge consequence drawn from it |
| [0004](0004-agent-executions-run-locally.md) | The agent executions are removed from CI |
| [0005](0005-a-workbook-sequences-skills.md) | A job's skill is a workbook that sequences other skills |
| [0006](0006-a-harness-is-deterministic-and-an-execution-script-only-sequences.md) | A harness is deterministic; an execution script may only sequence |
| [0007](0007-a-procedure-states-decisions-and-emits-asks.md) | A procedure states decisions and emits asks |
| [0008](0008-the-machinery-moved-to-the-factory.md) | The agent machinery moved to the factory |
| [0009](0009-verify-requires-current-mutation-evidence.md) | Verify requires current mutation evidence — superseded by [0010](0010-the-loop-runs-no-mutation.md) and by [0020](0020-mutation-testing-is-removed.md) |
| [0010](0010-the-loop-runs-no-mutation.md) | The loop runs no mutation; the changed-files workflow is the oracle — superseded by [0014](0014-verify-runs-the-changed-files-mutation-check.md) and by [0020](0020-mutation-testing-is-removed.md) |
| [0011](0011-an-oracle-runs-or-is-withdrawn.md) | An oracle either runs or is withdrawn in writing: lint fails on a warning, `pnpm security` stays weekly, and a test file's repetition is the review's — superseded by [0020](0020-mutation-testing-is-removed.md) for its record of the mutation workflows |
| [0012](0012-the-entry-files-state-this-repositorys-facts.md) | The entry files state this repository's facts and link the factory; `AGENTS.md` is a contract plus pointers |
| [0013](0013-a-finding-is-disposed-of-in-one-of-three-records.md) | A finding is disposed of in one of three records: repaired, filed as an issue with acceptance criteria and a readiness marker, or named as a non-goal |
| [0014](0014-verify-runs-the-changed-files-mutation-check.md) | Verify runs the changed-files mutation check: two files cost 160 s against a 900 s pass budget, one line per file carrying a mutant no test executes names the failure, and a diff too wide fails clean rather than at the stage bound — superseded by [0015](0015-the-gate-reads-coverage-of-the-changed-lines.md) and by [0020](0020-mutation-testing-is-removed.md) |
| [0015](0015-the-gate-reads-coverage-of-the-changed-lines.md) | The gate reads coverage of the changed lines: `scripts/coverage-changed.mjs` runs in `scripts/factory-verify.sh` in place of the Stryker pass, prints one `FAIL coverage-changed:<file>:<line>` per changed line no unit test executes and nothing when the selection is empty, judges `dir/src` under the mutation package roots, and leaves mutation as the weekly report and the on-demand pass — superseded by [0020](0020-mutation-testing-is-removed.md) |
| [0016](0016-the-upgrades-null-source-test-keeps-its-one-equivalent-mutant.md) | The version-6 upgrade's null-source test keeps its one equivalent mutant: the six mutants on the guard's duplicated conditions go with the lines, and the survivor on `event.sourceId === null` is unobservable because `ChainStateUtxo.walletId` is a non-empty string and the identity is wallet-scoped |
| [0017](0017-a-binding-is-what-rule-4-reads.md) | A binding is what rule 4 reads: a declaration, a destructuring pattern, or a parameter list of the case body — an arrow's, a `function`'s, a method shorthand's or a `catch` clause's — and never a call's argument list, so the guard's skip widens deliberately and §8.4, §9.1, the test-strategy row and the check's header name the bare identifier bound to a literal as the shape it refuses |
| [0018](0018-a-module-with-no-mutable-node-owes-no-mutation-evidence.md) | A module with no mutable node owes no mutation evidence: a changed module whose statements are all imports, types, ambient declarations and re-exports is read from its own source by `declaresBehaviour` and dropped from the selection, a source the scan cannot account for is behaviour, and a report entry that carries a mutant is judged whatever the module now declares — superseded by [0020](0020-mutation-testing-is-removed.md) |
| [0019](0019-the-measure-refuses-a-test-selector.md) | The measure refuses a test selector: the unit gate is 44% of a 364 s cold verify and verify is 4.4% of the 88.8 min median cycle, so the whole gate is under 2% of the run and its removal would not shorten the wait; a subset run also fails the suites' 80% coverage thresholds and leaves `coverage-changed` judging an artifact that names every unselected line, while the recorded window holds no failing unit test at all — 0 misses of 61 judged runs, which settles nothing |
| [0020](0020-mutation-testing-is-removed.md) | Mutation testing is removed from this repository: nothing mutates, nothing judges a report, and the changed-lines coverage gate `scripts/coverage-changed.mjs` is the whole of the per-change rule over the package roots `scripts/lib/coverage-packages.json` names, with the runner's nine config files, its workflow and controls, and its five scripts deleted |
| [0021](0021-a-repetition-a-helper-performs-is-decided-by-a-check.md) | A repetition a helper performs is decided by a check: `scripts/check-arrange-blocks.mjs` refuses a test file's run of four or more normalised lines at its third copy where an exported helper already performs those steps, the tree's own blocks are declared per block and may only go down, and the review keeps the repetition no helper performs — supersedes [0011](0011-an-oracle-runs-or-is-withdrawn.md) for its `review`-as-oracle sentence and its no-check-no-budget consequence |
| [0022](0022-a-failing-scenarios-cause-follows-its-signature.md) | A failing scenario's cause follows its signature: the integration gate prints the report's own `error`/`errors[]` text beneath the same `FAIL apps/web/playwright/<file>::<title>` line it printed before, each cause line carrying the `cause: ` prefix so no line the engine counts is a cause, bounded to twelve lines per block, with Playwright's stderr printed once for the gate when no case names a cause — the signature set and the verdict lines do not move |
| [0023](0023-the-implement-stage-runs-the-checks-its-slice-could-break.md) | The implement stage runs the checks its slice could break: `CONTRIBUTING.md` §9.3 names lint, typecheck, the unit specs covering the changed files with coverage off, and the Playwright spec of a changed web slice, each with what decides whether it ran, while the verify that follows the stage keeps the whole-tree and whole-report gates — supersedes nothing |
