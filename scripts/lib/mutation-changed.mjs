/**
 * The decisions a changed-files mutation pass makes: which runs to make, what
 * one run's report means, and how long the pass may take. The runner, the report
 * reader and the file system are injected, so every decision here is pinned by
 * `pnpm test:scripts` without a Stryker run.
 *
 * The coverage rule itself is not here: it lives in `./mutation-evidence.mjs`,
 * which CI's gate and the person's command read too, so a report cannot be
 * judged two ways (ADR-0009).
 */
import { join } from "node:path";
import {
  missingFromReport,
  REPORT_FILE,
  staleEvidence,
  survivingMutants,
  uncoveredFiles,
} from "./mutation-evidence.mjs";

/**
 * The whole pass, across every selected package. A run that reaches it is a
 * `FAIL` the pass prints itself, so the engine's stage bound is never what cuts
 * it off mid-instrumentation.
 */
export const BUDGET_MS = 900_000;

export const PASS_LINE = "PASS mutation-changed";
export const FAIL_LINE = "FAIL mutation-changed";

/** One file carrying a mutant no test executed. */
export const failureLine = (dir, file) => `${FAIL_LINE}:${dir}/${file}`;

export const reportPath = (entry) => join(entry.dir, REPORT_FILE);

/** The arguments of CI's run, so the local gate and the workflow cannot diverge. */
export const strykerArgs = (files) => [
  "run",
  "stryker.pull-request.config.json",
  "--mutate",
  files.join(","),
];

export const runsFor = (selected) =>
  selected.map((entry) => ({ entry, args: strykerArgs(entry.files) }));

export const remainingMs = (elapsedMs, budgetMs = BUDGET_MS) =>
  Math.max(0, budgetMs - elapsedMs);

export const exhausted = (elapsedMs, budgetMs = BUDGET_MS) =>
  remainingMs(elapsedMs, budgetMs) === 0;

const identical = (left, right) => Buffer.compare(left, right) === 0;

const IGNORED_DIRECTORIES = new Set([
  ".next",
  ".stryker-tmp",
  ".turbo",
  "coverage",
  "dist",
  "node_modules",
  "reports",
]);

const SOURCE_FILE = /\.(?:[cm]?[jt]sx?)$/;

/**
 * The files a run may rewrite, which is more than the files it mutates: Stryker
 * writes `// @ts-nocheck` into every file its type-check program loads and puts
 * them back from its own backup at the end, so a run killed before that leaves
 * the blanket behind. The pass snapshots all of them.
 */
export const mutableFiles = (dir, readdir) => {
  const found = [];

  const walk = (relative) => {
    for (const entry of readdir(join(dir, relative))) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRECTORIES.has(entry.name)) {
          walk(join(relative, entry.name));
        }
      } else if (SOURCE_FILE.test(entry.name)) {
        found.push(join(relative, entry.name));
      }
    }
  };

  walk("");

  return found;
};

/** The bytes every file a run may rewrite holds before it starts. */
export const snapshotFiles = (dir, files, read) =>
  files.map((file) => ({
    path: join(dir, file),
    bytes: read(join(dir, file)),
  }));

/**
 * Puts every snapshotted file back and answers the ones that did not come back
 * byte-identical. A restore that cannot be verified is itself a failure, never a
 * silently dirty tree.
 */
export const restoreFiles = (snapshot, { read, write }) => {
  const unrestored = [];

  for (const { path, bytes } of snapshot) {
    if (!identical(read(path), bytes)) {
      write(path, bytes);
    }
    if (!identical(read(path), bytes)) {
      unrestored.push(path);
    }
  }

  return unrestored;
};

/** How many surviving mutants a run names, so the log stays readable. */
export const SURVIVORS_SHOWN = 10;

/**
 * What one package's finished run contributes. `report` is its parsed JSON, or
 * null when the run left none. A report this tree cannot trust is a failure of
 * the gate rather than a claim about a file; the verdict on a file comes from
 * the report's `NoCoverage` status, never from Stryker's exit code.
 */
export const judge = ({ entry, files, report, readSource }) => {
  const shown = reportPath(entry);

  if (report === null || report === undefined) {
    return { lines: [FAIL_LINE], diagnostics: [`  no report at ${shown}`] };
  }

  const missing = missingFromReport(report, files);
  if (missing.length > 0) {
    const named = missing.map((file) => `${entry.dir}/${file}`).join(", ");
    return {
      lines: [FAIL_LINE],
      diagnostics: [`  ${shown} does not cover ${named}`],
    };
  }

  const stale = staleEvidence(
    report,
    Object.keys(report.files ?? {}),
    readSource,
  );
  if (stale.length > 0) {
    const named = stale.map((file) => `${entry.dir}/${file}`).join(", ");
    return {
      lines: [FAIL_LINE],
      diagnostics: [`  ${shown} was written from other bytes for ${named}`],
    };
  }

  const survivors = survivingMutants(report);
  const diagnostics = survivors
    .slice(0, SURVIVORS_SHOWN)
    .map(
      ({ file, line, mutator }) =>
        `  survived ${entry.dir}/${file}:${line} (${mutator})`,
    );
  if (survivors.length > SURVIVORS_SHOWN) {
    diagnostics.push(
      `  and ${survivors.length - SURVIVORS_SHOWN} more surviving mutant(s) in ${shown}`,
    );
  }
  const uncovered = uncoveredFiles(report);

  if (uncovered.length > 0) {
    return {
      lines: uncovered.map((file) => failureLine(entry.dir, file)),
      diagnostics,
    };
  }

  return { lines: [PASS_LINE], diagnostics };
};

/**
 * The lines the whole pass prints. One passing run does not make a pass: a
 * package that failed keeps its `FAIL` lines and the `PASS` line is dropped, so
 * a green line cannot sit beside a red one. No run at all prints nothing, because
 * a gate that did not run must not read as one that passed (ADR-0011).
 */
export const judgePass = (outcomes) => {
  const diagnostics = outcomes.flatMap((outcome) => outcome.diagnostics);
  const lines = outcomes.flatMap((outcome) => outcome.lines);
  const failed = lines.some((line) => line.startsWith("FAIL "));

  return {
    lines: failed
      ? lines.filter((line) => line.startsWith("FAIL "))
      : lines.length > 0
        ? [PASS_LINE]
        : [],
    diagnostics,
    passed: !failed,
  };
};
