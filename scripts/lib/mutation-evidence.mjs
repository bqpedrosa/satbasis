/**
 * The rules a changed-files mutation report is judged by, with no filesystem
 * or git access, so each one is a unit a test can pin.
 *
 * `.github/scripts/check-mutation-no-coverage.mjs` runs the coverage rule in CI,
 * `.github/scripts/select-changed-mutation-files.mjs` runs the selection rule to
 * choose what the pull request's mutation run mutates, and
 * `scripts/mutation-evidence.mjs` runs all three where the factory's verify stage
 * does. All three read them here, so a report cannot be judged two ways.
 */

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
