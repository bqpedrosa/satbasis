/**
 * The rules a changed-files mutation report is judged by, with no filesystem
 * or git access, so each one is a unit a test can pin.
 *
 * `.github/scripts/check-mutation-no-coverage.mjs` runs the coverage rule in CI,
 * `.github/scripts/select-changed-mutation-files.mjs` runs the selection rule to
 * choose what the pull request's mutation run mutates, `scripts/mutation-evidence.mjs`
 * runs all three where the factory's verify stage does, and
 * `scripts/lib/mutation-changed.mjs` judges the pass `pnpm verify` makes through
 * `scripts/mutation-changed.mjs`. All of them read them here, so a report cannot
 * be judged two ways.
 */

/** Where a package's pull-request mutation run writes its report. */
export const REPORT_FILE = "reports/mutation/pull-request.json";

/** The changed source files a package's mutation report must cover. */
export const selectChanged = (packages, changedPaths) => {
  const selected = [];

  for (const entry of packages) {
    const include = new RegExp(entry.include);
    const exclude =
      entry.exclude === undefined ? null : new RegExp(entry.exclude);
    const files = changedPaths
      .map((path) => path.replace(/\\/g, "/"))
      .filter((path) => path.startsWith(`${entry.dir}/`))
      .filter((path) => !/(\.d\.ts|\.test\.tsx?|\.spec\.tsx?)$/.test(path))
      .filter((path) => !/(^|\/)index\.tsx?$/.test(path))
      .filter((path) => include.test(path))
      .filter((path) => exclude === null || !exclude.test(path))
      .map((path) => path.slice(entry.dir.length + 1));

    if (files.length > 0) {
      selected.push({ ...entry, files });
    }
  }

  return selected;
};

/** Every mutant of the changed files that no test even executed. */
export const uncoveredMutants = (report) => {
  const uncovered = [];

  for (const [file, data] of Object.entries(report.files ?? {})) {
    for (const mutant of data.mutants ?? []) {
      if (mutant.status === "NoCoverage") {
        uncovered.push({ file, line: mutant.location?.start?.line ?? "?" });
      }
    }
  }

  return uncovered;
};

/**
 * The files carrying at least one mutant no test executed, one entry per file:
 * the verdict is per file, so several uncovered mutants in one file are one
 * failure line rather than several.
 */
export const uncoveredFiles = (report) => [
  ...new Set(uncoveredMutants(report).map(({ file }) => file)),
];

/** The files whose mutants a test executed, whatever the tests then did. */
export const survivingMutants = (report) => {
  const survived = [];

  for (const [file, data] of Object.entries(report.files ?? {})) {
    for (const mutant of data.mutants ?? []) {
      if (mutant.status === "Survived") {
        survived.push({
          file,
          line: mutant.location?.start?.line ?? "?",
          mutator: mutant.mutatorName ?? "?",
        });
      }
    }
  }

  return survived;
};

/** The changed files the report says nothing about. */
export const missingFromReport = (report, files) =>
  files.filter((file) => report.files?.[file] === undefined);

/**
 * The files whose recorded source is not the source on disk. A report is
 * evidence about the tree it was written from and nothing else, so this is
 * what makes a stale report a failure rather than a pass.
 */
export const staleEvidence = (report, files, readSource) =>
  files.filter((file) => {
    const recorded = report.files?.[file]?.source;
    return typeof recorded !== "string" || recorded !== readSource(file);
  });
