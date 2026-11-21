/**
 * The decisions a changed-lines coverage gate makes: which changed files it
 * judges, what one line of a package's coverage artifact means, and what the gate
 * prints. The artifact reader and the suite runner are the CLI's, so every rule
 * here is a unit `pnpm test:scripts` pins without running a suite.
 *
 * The rule is the one ADR-0014 stated over a Stryker report and ADR-0015 keeps: a
 * changed source line no unit test executes fails the gate. It is read from the
 * unit suites' istanbul report (`coverage/coverage-final.json`), so the verdict
 * is a replay of the run the unit gate already made rather than a mutation run.
 *
 * The judged set is the tree's changed source under the package directories
 * `mutation-packages.json` names, minus test files and fixtures. A judged file the
 * artifact does not carry is silent rather than a failure, because a package
 * instruments only what its unit suite owns: a route component is Playwright's
 * (ADR-0015 states that reach).
 */
import { relative } from "node:path";

export const PASS_LINE = "PASS coverage-changed";
export const FAIL_LINE = "FAIL coverage-changed";

/** One changed line no test executes. */
export const failureLine = (file, line) => `${FAIL_LINE}:${file}:${line}`;

const isTestFile = (path) => /\.(?:test|spec)\.(?:[cm]?[jt]sx?)$/.test(path);

const FIXTURE_DIRECTORIES = new Set([
  "test",
  "fixtures",
  "__tests__",
  "__fixtures__",
]);

const toPosix = (path) => path.replace(/\\/g, "/");

/** A path a report's absolute key names, relative to the tree the gate judges. */
const inTree = (path) =>
  !(
    path.startsWith("../") ||
    path.startsWith("/") ||
    /^[A-Za-z]:\//.test(path)
  );

/**
 * The changed paths a package's unit report is asked about. A path is judged when
 * it sits under one of the package source roots, and is not a test file or
 * something a fixture or test-support directory holds.
 */
export const judgedPaths = (packages, paths) => {
  const judged = [];

  for (const entry of packages) {
    const root = `${entry.dir}/src/`;
    const files = paths
      .map(toPosix)
      .filter((path) => path.startsWith(root))
      .filter((path) => !isTestFile(path))
      .filter(
        (path) =>
          !path.split("/").some((segment) => FIXTURE_DIRECTORIES.has(segment)),
      );

    if (files.length > 0) judged.push({ ...entry, files });
  }

  return judged;
};

/**
 * A parsed `coverage-final.json` keyed by repository-relative path. The report
 * names each instrumented file by absolute path, and a key outside the tree is
 * not this tree's artifact.
 */
export const artifactPaths = (artifact, root) =>
  Object.fromEntries(
    Object.entries(artifact ?? {})
      .map(([file, record]) => [toPosix(relative(root, file)), record])
      .filter(([path]) => inTree(path)),
  );

const statements = (record) =>
  Object.entries(record.statementMap ?? {}).map(([id, loc]) => ({
    loc,
    count: record.s?.[id] ?? 0,
  }));

const branches = (record) =>
  Object.entries(record.branchMap ?? {}).map(([id, branch]) => ({
    loc: branch.loc ?? branch.locations?.[0] ?? {},
    counts: record.b?.[id] ?? [],
  }));

const contains = (loc, line) =>
  loc.start?.line <= line && line <= loc.end?.line;

/**
 * The changed lines no test executes. A line is uncovered when no statement whose
 * range contains it has a non-zero count, or when a branch starting on it was
 * never taken. A line carrying neither — blank, comment, type-only — is not a
 * line a test could execute and prints nothing.
 */
export const uncoveredLines = (changed, record) => {
  const covered = statements(record);
  const branchPoints = branches(record);

  return changed.filter((line) => {
    const here = covered.filter(({ loc }) => contains(loc, line));
    const at = branchPoints.filter(({ loc }) => loc.start?.line === line);

    if (here.length === 0 && at.length === 0) return false;

    const executed = here.some(({ count }) => count > 0);
    const untaken = at.some(
      ({ counts }) => counts.length > 0 && counts.every((count) => count === 0),
    );

    if (here.length > 0 && !executed) return true;

    return untaken;
  });
};

/**
 * The lines the whole gate prints. No judged path prints nothing, because a gate
 * that did not run must not read as one that passed (ADR-0011). A package with no
 * readable artifact is a `FAIL` with no colon: the gate could not produce a
 * verdict at all, which is not a claim about a line. Otherwise one `FAIL` line per
 * uncovered changed line wins over the `PASS` line, and a green gate prints
 * exactly one `PASS`.
 */
export const judge = ({ judged, changed, artifacts }) => {
  if (judged.length === 0) return { lines: [], diagnostics: [], passed: true };

  const lines = [];
  const diagnostics = [];

  for (const { dir, files } of judged) {
    const artifact = artifacts?.[dir] ?? null;

    if (artifact === null) {
      diagnostics.push(
        `  no readable coverage artifact at ${dir}/coverage/coverage-final.json`,
      );
      lines.push(FAIL_LINE);
      continue;
    }

    for (const file of files) {
      const record = artifact[file];
      if (record === undefined) continue;

      for (const line of uncoveredLines(changed[file] ?? [], record)) {
        lines.push(failureLine(file, line));
      }
    }
  }

  const failed = lines.some((line) => line.startsWith("FAIL "));

  return {
    lines: failed
      ? lines.filter((line) => line.startsWith("FAIL "))
      : [PASS_LINE],
    diagnostics,
    passed: !failed,
  };
};
