/**
 * What the factory's own run records say, as numbers: which stages a run paid
 * for, how long each took, and what a `verify` attempt printed. Every function
 * here reads text and returns a value, so `pnpm test:scripts` pins the arithmetic
 * without a run directory and `scripts/measure-cycle.mjs` and
 * `scripts/selection-miss.mjs` are the only file-system readers.
 *
 * The records are the engine's, not this repository's: `.factory/runs/<id>/`
 * holds one `history.ndjson` line per stage action (`ms` is the stage's wall
 * clock, `at` when it finished), a `status.json` whose `createdAt`/`updatedAt`
 * bound the run, and the `evidence/verify-*.log` one attempt printed.
 */

/** The parsed history of one run. A line the engine wrote badly is dropped. */
export const historyRows = (text) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });

/**
 * The attempts a run actually paid for: `action: "run"` with a wall clock. A
 * skipped verify and a row the engine did not time are not attempts.
 */
export const verifyAttempts = (rows) =>
  rows.filter(
    (row) =>
      row.stage === "verify" &&
      row.action === "run" &&
      typeof row.ms === "number",
  );

export const verifySkips = (rows) =>
  rows.filter((row) => row.stage === "verify" && row.action === "skip");

/** Every stage's recorded wall clock, which is what the run spent executing. */
export const stageMs = (rows) =>
  rows
    .filter((row) => typeof row.ms === "number")
    .reduce((total, row) => total + row.ms, 0);

/** The wall clock between dispatch and the run's last recorded update. */
export const cycleMs = (status) => {
  const start = Date.parse(status?.createdAt ?? "");
  const end = Date.parse(status?.updatedAt ?? "");

  return Number.isFinite(start) && Number.isFinite(end) && end > start
    ? end - start
    : null;
};

/** The p-quantile of a sample, interpolating between neighbours. */
export const quantile = (values, p) => {
  if (values.length === 0) return null;

  const sorted = [...values].sort((left, right) => left - right);
  const position = (sorted.length - 1) * p;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const weight = position - lower;

  return sorted[lower] + (sorted[upper] - sorted[lower]) * weight;
};

export const median = (values) => quantile(values, 0.5);

export const mean = (values) =>
  values.length === 0
    ? null
    : values.reduce((total, value) => total + value, 0) / values.length;

/** A duration in minutes, to one decimal. */
export const minutes = (ms) =>
  ms === null ? null : Math.round(ms / 6000) / 10;

const PASS_LINE = /^PASS (.+)$/;
const FAIL_LINE = /^FAIL (.+)$/;

/**
 * What one verify attempt printed. The engine parses exactly these lines
 * (`factory.toml`'s `commands.verify`, dark-factory ADR-0065), so the same lines
 * are what a reading of the record can trust; the transcript around them carries
 * a suite's own output only when the suite failed.
 */
export const verifyVerdict = (text) => {
  const passes = [];
  const failures = [];

  for (const line of text.split("\n")) {
    const pass = PASS_LINE.exec(line.trim());
    const fail = FAIL_LINE.exec(line.trim());

    if (pass !== null) passes.push(pass[1].trim());
    if (fail !== null) failures.push(fail[1].trim());
  }

  return { passes, failures };
};

/** The gates a failing signature belongs to, from its own shape. */
export const gateOf = (signature) => {
  if (signature.startsWith("apps/web/playwright/")) return "scenario";
  if (signature.startsWith("coverage-changed")) return "coverage-changed";

  return ["lint", "typecheck", "unit", "integration"].includes(signature)
    ? signature
    : "unit";
};

/**
 * The test file a unit failure names. vitest prints a case as
 * `<file> > <suite> > <case>`, and the file is relative to the package root, so
 * the signature alone does not say which package it belongs to — a reading of the
 * record has to match it against a candidate path's tail.
 */
export const unitTestFile = (signature) => {
  const [file] = signature.split(" > ");

  return /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file) ? file : null;
};

/**
 * The files a run's `diff.patch` touches, on the new side of the diff. A block
 * marked `deleted file mode` is left out: a removed path is not a source this
 * tree has, which is the rule `scripts/lib/changed-paths.mjs` already states.
 */
export const changedPathsInPatch = (text) =>
  text
    .split(/^diff --git /m)
    .slice(1)
    .flatMap((block) => {
      const header = /^a\/(.+?) b\/(.+)$/m.exec(block);
      if (header === null || /^deleted file mode /m.test(block)) return [];
      return [header[2]];
    });

/** One run's numbers, from the three files it leaves. */
export const runRecord = ({ id, status, history, verdicts = [] }) => {
  const attempts = verifyAttempts(history);

  return {
    id,
    cycle: cycleMs(status),
    spent: stageMs(history),
    verify: attempts.reduce((total, row) => total + row.ms, 0),
    attempts: attempts.length,
    skips: verifySkips(history).length,
    verdicts,
  };
};
