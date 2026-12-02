/**
 * What the integration gate prints from a Playwright JSON report: one signature
 * line per failing spec, and beneath it the cause the report carries for that
 * spec. Every rule here is a value `pnpm test:scripts` pins without running a
 * suite, and `scripts/playwright-failures.mjs` is the only reader of stdin and
 * of the stderr file.
 *
 * The signature is the engine's key: the same `FAIL
 * apps/web/playwright/<file>::<title>` line the gate printed before
 * `scripts/factory-verify.sh` was asked to carry a cause (ADR-0022). The cause is
 * inert text beside those lines, so every cause line carries a fixed prefix that
 * no verdict pattern matches: `scripts/lib/verify-records.mjs` trims a line
 * before it tests `PASS`/`FAIL`, which is why indentation alone would not keep a
 * stack frame out of the count.
 *
 * Only the report's own error text is read. A result's `stdout`, `stderr`,
 * `attachments`, `error.value` and `error.snippet` hold page content — a typed
 * passphrase among it — and never reach the transcript (CONTRIBUTING.md §5.4,
 * §7.6).
 */

export const CAUSE_LINE_BOUND = 12;

const CAUSE_PREFIX = "  cause: ";
// biome-ignore lint/suspicious/noControlCharactersInRegex: the ESC byte is the start of the SGR sequence this strips, not a typo
const ANSI_SGR = /\u001b\[[0-9;]*m/g;
const SIGNATURE_PREFIX = "FAIL apps/web/playwright/";

const isFailure = (test) =>
  test.status !== "expected" && test.status !== "skipped";

const isFailedAttempt = (result) =>
  result.status !== "passed" && result.status !== "skipped";

/** Every spec's tree, in the order the report walks it: specs, then children. */
const specsIn = (report) => {
  const specs = [];

  const walk = (suite) => {
    for (const spec of suite.specs ?? []) specs.push(spec);
    for (const child of suite.suites ?? []) walk(child);
  };

  for (const suite of report.suites ?? []) walk(suite);

  return specs;
};

const linesOf = (text) => String(text ?? "").split("\n");

const locationLine = (location) =>
  location === undefined
    ? null
    : `${location.file}:${location.line}:${location.column}`;

/** The cause a result's own `error` carries: its message, then its stack. */
const errorLines = (error) => [
  ...linesOf(error.message),
  ...linesOf(error.stack),
];

/** The cause a result's `errors[]` carries when it has no `error`. */
const errorsLines = (errors) =>
  errors.flatMap((entry) => {
    const location = locationLine(entry.location);

    return location === null
      ? linesOf(entry.message)
      : [...linesOf(entry.message), location];
  });

/** The attempt whose failure is the cause, and its own error text. */
const causeOf = (test) => {
  const result = (test.results ?? []).find(isFailedAttempt);

  if (result === undefined) return null;

  if (result.error !== undefined && result.error !== null) {
    return errorLines(result.error);
  }

  const errors = result.errors ?? [];

  return errors.length === 0 ? null : errorsLines(errors);
};

/**
 * A block's printed lines: ANSI stripped, blank lines dropped, a line the block
 * already printed skipped (a stack opens by echoing its message), then bounded so
 * a long stack cannot crowd out the signatures of the cases after it.
 */
const blockOf = (cause) => {
  const seen = new Set();
  const kept = [];

  for (const line of cause) {
    const clean = line.replace(ANSI_SGR, "");

    if (clean.trim() === "" || seen.has(clean)) continue;
    if (kept.length === CAUSE_LINE_BOUND) break;

    seen.add(clean);
    kept.push(clean);
  }

  return kept.map((line) => `${CAUSE_PREFIX}${line}`);
};

/**
 * The transcript for a report and the gate's stderr. An unreadable report or one
 * that names no failing spec renders nothing, so the shell's `[ -z ]` branch can
 * keep `cat "$err"` and its own `FAIL integration`; otherwise each failing spec
 * prints its signature and, when the report carries one, its cause. Playwright's
 * stderr is the gate-level fallback and is printed once, only when no case named
 * a cause.
 */
export const renderTranscript = (reportText, stderrText) => {
  let report;

  try {
    report = JSON.parse(reportText);
  } catch {
    return "";
  }

  const lines = [];
  let anyCause = false;

  for (const spec of specsIn(report)) {
    const test = (spec.tests ?? []).find(isFailure);

    if (test === undefined) continue;

    lines.push(`${SIGNATURE_PREFIX}${spec.file}::${spec.title}`);

    const cause = causeOf(test);

    if (cause === null) continue;

    const block = blockOf(cause);

    if (block.length === 0) continue;

    anyCause = true;
    lines.push(...block);
  }

  if (lines.length === 0) return "";

  if (!anyCause) lines.push(...blockOf(linesOf(stderrText)));

  return lines.join("\n");
};
