# ADR-0024: A report with no failing spec names the report's own error

Date: 2026-12-02

[0022](0022-a-failing-scenarios-cause-follows-its-signature.md) gave a failing
scenario its cause: the integration gate prints the report's own
`error`/`errors[]` text beneath the same
`FAIL apps/web/playwright/<file>::<title>` line it printed before. A suite can
fail before a spec exists, though. A spec file that throws at load leaves
`suites: []` and puts the cause in the report's top-level `errors[]`, so the
renderer found no failing spec and rendered nothing — and
`scripts/factory-verify.sh`'s `[ -z "$signatures" ]` branch fell back to
`cat "$err"`, which holds only pnpm's banner, plus one bare `FAIL integration`.

Measured on 2026-12-02 with Playwright 1.64.1 and a spec whose module throws at
load (`throw new Error("boom-at-load-484")`): the report parses with `suites: []`
and two top-level `errors[]` entries — `Error: boom-at-load-484`, carrying a
`stack`, a `location` and a `snippet`, then `Error: No tests found.`, carrying no
`location` — while stderr holds only `Error: ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL`
and three indented lines naming the workspace.

## Decision

`scripts/lib/playwright-failures.mjs` prints the gate's verdict for that shape
itself, because the shell's call site cannot: a renderer that returns anything
suppresses the fallback. The transcript's shapes are:

| Shape | What the transcript carries |
| --- | --- |
| Failing spec | unchanged from ADR-0022: one signature per failing spec and, beneath it, that spec's bounded cause |
| No failing spec, top-level `errors` a non-empty array | one `FAIL integration` line, then one block: every entry in report order, each entry's `message` lines then its own `stack` lines, every line prefixed `  cause: ` |
| No failing spec with `errors` absent, `null` or `[]`; or an unreadable report | nothing, so the shell keeps `cat "$err"` and its own `FAIL integration` exactly as before |
| Prefix | every cause line is printed as `  cause: <line>`. `scripts/lib/verify-records.mjs` trims a line before it tests `PASS`/`FAIL`, so indentation alone would not keep a frame out of the count; the prefix does |
| Bound | one block for the gate, at most `CAUSE_LINE_BOUND = 12` lines across every entry — not one block per entry — so a long load-error stack cannot crowd the transcript |
| Repetition | a line the block already printed is skipped (a stack opens by echoing its message) and blank lines are dropped |
| Escapes | ANSI SGR sequences are stripped, because the JSON report keeps its colour even when redirected |
| Gate-level line | the line's presence depends on `errors` being a non-empty array, not on the block having lines: an entry carrying neither `message` nor `stack` still prints `FAIL integration` alone, and prints no `undefined` |
| Stderr | Playwright's stderr is not appended when the report's own error supplied the cause. It stays the fallback for a report with no failing spec and no top-level error, and for the cases that named no cause, as ADR-0022 states |
| Never read | a top-level entry's `location` and `snippet`, and a result's `stdout`, `stderr`, `attachments` and `error.value`, hold page content and reach no transcript (`CONTRIBUTING.md` §5.4, §7.6) |
| Counted | exactly one `FAIL integration` line per gate, so the engine counts the same one line it counted before, and the "same signature three times" stop rule reads one key |

`scripts/playwright-failures.mjs` and `scripts/factory-verify.sh` do not move:
the CLI still reads the report on stdin and the stderr file's path in `argv[2]`,
and the shell still decides its fallback from `[ -z "$signatures" ]`.

## Supersedes

- ADR-0022 §Decision's "The module prints signatures or nothing; the shell keeps
  the verdict", for a report that names no failing spec and carries a top-level
  error: the module now prints that gate's verdict and its cause, and the shell
  keeps the fallback only for the shapes above.
- ADR-0022 §Decision's Gate-level block row, "only when no case named a cause",
  widened to "when neither a case nor the report named a cause".
- ADR-0022 §Consequences' bullet that says a spec file which fails to load "keeps
  printing stderr and `FAIL integration`", and hands that shape to `#491`.

No accepted record is edited. Every other clause of ADR-0022 stands, the
case-level signature and cause block included.

## Consequences

- `scripts/lib/playwright-failures.test.mjs` holds the shape case by case:
  "renders FAIL integration and the report's top-level error for a report that
  names no failing spec" pins the exact bytes, "counts the load-error transcript
  as one integration failure and no pass" reads them through
  `scripts/lib/verify-records.mjs`'s `verifyVerdict`, and the bound, the report
  order, the never-read fields, the entry without either field, the empty report,
  the report without a `suites` member, the stderr rule and the unchanged
  case-level shape each have their own case in the same file. `pnpm test:scripts`
  runs them; `scripts/check-test-assertions.mjs` walks `apps/` and `packages/`
  only, so `CONTRIBUTING.md` §9.1 is the gate and the review reads their strength.
- `node scripts/playwright-failures.mjs <err> < <report>` on the measured report
  prints `FAIL integration`, then the five cause lines its two entries carry, and
  no pnpm banner. `bash scripts/factory-verify.sh <id>` on a tree whose spec file
  throws at load prints that same line in the place the gate printed it before —
  after the earlier gates' `PASS` lines — with the block beneath it, and exits
  non-zero.
- Reversal: if a later shape needs the report's own `location` or `snippet`, that
  is a new record, because the never-read row above and ADR-0022's are the same
  rule.
