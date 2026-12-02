# ADR-0022: A failing scenario's cause follows its signature

Date: 2026-12-02

The integration gate read only `spec.file` and `spec.title` out of Playwright's
JSON report and then deleted the report and its stderr, so a red scenario reached
a run as a case name and nothing else. `scripts/factory-verify.sh`'s header said
a failure line is "never a line number or an error message, which change without
the failure changing", and dark-factory's implement skill tells the round the gate
wakes to read the newest `evidence/verify-*.log` "for what the gate printed … the
log is the error itself". For this gate the log carried no error.

Run 461-2 measured the loss. `.factory/runs/461-2/evidence/verify-3.log:337` is
the one line in the whole log that names the failure, and it is the signature:

```
FAIL apps/web/playwright/settings.spec.ts::refuses the wrong passphrase and leaves the data alone
```

The stack, the expected and received values and the dialog state were in the
report the gate removed. The signature is also the engine's stable key, so the
same `FAIL` three times stops the run as "the approach is unsound": a case with
no readable cause is three rounds of guessing. Run 478-2's one gate at
`.factory/runs/478-2/evidence/verify-1.log:948-1053` printed 106 signatures and no
cause at all, which is why the block below is bounded rather than open-ended.

## Decision

`scripts/lib/playwright-failures.mjs` is a pure renderer — report text and stderr
text in, transcript text out — and `scripts/playwright-failures.mjs` is its I/O:
the report on stdin, the stderr file's path in `argv[2]`, the transcript on
stdout. `scripts/factory-verify.sh` calls it in place of the inline `node -e` walk
and keeps what only the shell can do: it runs the gate, names the two temporary
files, decides the legacy fallback, sets `failed` and exits. The transcript's
shapes are:

| Shape | What the transcript carries |
| --- | --- |
| Signature | `FAIL apps/web/playwright/<spec.file>::<spec.title>`, unframed and unprefixed, one per failing spec, in report order — the bytes the gate printed before this change |
| Failing spec | any `test` in `spec.tests` whose `status` is neither `expected` nor `skipped` (`flaky` included); the cause is that spec's first such test, then its first `result` whose `status` is neither `passed` nor `skipped` |
| Cause, primary | that result's `error.message` lines, then its `error.stack` lines |
| Cause, fallback | only when `error` is absent: each `errors[]` entry's `message` lines, then its `location` as `<file>:<line>:<column>`; `JSONReportError` carries no stack, so no `undefined` reaches the transcript |
| Prefix | every block line is printed as `  cause: <line>`. `scripts/lib/verify-records.mjs` trims a line before it tests `PASS`/`FAIL`, so indentation alone would not make a frame inert; the prefix does, and a cause line can never be counted as a verdict or attributed to `unit` by `gateOf` |
| Bound | at most `CAUSE_LINE_BOUND = 12` lines per block — per case, and once for the gate-level block — so a long stack cannot crowd out the signatures of the cases after it. A signature is printed before its block and is never one of the bounded lines |
| Repetition | a line the block already printed is skipped (a stack opens by echoing its message) and blank lines are dropped |
| Escapes | ANSI SGR sequences are stripped, because the JSON report keeps its colour even when redirected to a file |
| Gate-level block | Playwright's stderr lines, once for the gate and never once per case, only when no case named a cause |
| Never read | `result.stdout`, `result.stderr`, `result.attachments`, `error.value` and `error.snippet`: those hold page content, and `CONTRIBUTING.md` §5.4 and §7.6 keep a credential out of a log sink |

**The module prints signatures or nothing; the shell keeps the verdict.** An
unreadable report, or one that names no failing spec, renders nothing, so
`scripts/factory-verify.sh`'s `[ -z "$signatures" ]` branch still runs
`cat "$err"` and `printf 'FAIL integration\n'` exactly as before, and its
`rm -f "$log" "$err"` and `exit "$failed"` are untouched. A green suite still
prints `PASS integration` and no other line.

## Why the bound is twelve

Measured against Playwright 1.64.1. A page-assertion failure's `stack` is 15 raw
lines, 11 of them non-blank once blanks go, and those 11 hold both the
`Expected:`/`Received:` diff and the source location; a plain assertion needs 8.
Twelve is the smallest round number that keeps both. Run 478-2's 106 failing cases
in one gate are what the bound exists for: 106 causes of hundreds of frames each
would bury the signatures the next round has to read.

## Consequences

- The gate's transcript carries exactly the `FAIL`/`PASS` lines the engine counts.
  `scripts/lib/playwright-failures.test.mjs`'s case "leaves every cause line inert
  to the reader that counts verdicts" renders a report whose cause text contains
  `FAIL …` and `PASS …` lines and asserts, through
  `scripts/lib/verify-records.mjs`'s `verifyVerdict`, that `failures` is exactly
  the signatures and `passes` is empty.
- `scripts/lib/playwright-failures.test.mjs` is registered in `package.json`'s
  `test:scripts`, which `pnpm lint` runs last, and its cases assert exact output
  bytes. `scripts/check-test-assertions.mjs` walks `apps/` and `packages/` only,
  so `CONTRIBUTING.md` §9.1 is the gate that runs this case and the review is what
  reads its strength.
- `scripts/factory-verify.sh`'s header states the signature, the cause and the
  prefix rule, so the sentence at its `:14` is completed rather than left
  contradicted.
- `bash scripts/factory-verify.sh 484` on a tree whose suites pass prints
  `PASS lint`, `PASS typecheck`, `PASS build`, `PASS unit` and
  `PASS integration`, and a cause prints only beneath a red scenario's signature.
- What this does not do: a spec file that fails to load produces no failing spec,
  so its cause sits in the report's top-level `errors[]` and the gate keeps
  printing stderr and `FAIL integration` for it; that shape is #491. A failing
  run's report and stderr are still removed after printing, and giving the bytes a
  durable home is #390. A failure's `stdout`, `stderr`, attachments and
  `error.value` are never printed, by the rule above.
- This record edits no accepted record. It adds one row to
  `docs/agents/adr/README.md` and is the reconciliation for that row.
