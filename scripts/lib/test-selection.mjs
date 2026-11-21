/**
 * Which unit tests a changed-file set has to run, and when the answer is "all of
 * them". Issue #455 asks for the rule — and for its misses — before any selector,
 * so nothing here runs a suite or prints a verdict: `scripts/selection-miss.mjs`
 * is the measurement, `scripts/lib/verify-records.mjs` is the run records, and
 * this module is the decision they are judged against.
 *
 * The rule narrows, so every uncertainty widens it (the ticket's conservatism):
 *
 * - a dependency record that is **missing** — a module the scan could not read, a
 *   specifier it could not resolve, a dynamic import it cannot follow, a changed
 *   source the scan never saw — is a reason to run more, never evidence that
 *   nothing can break;
 * - a **shared** path (a barrel, a test helper, a fixture, a vitest config or
 *   setup file) is a path many tests reach without naming it, so the record
 *   cannot say who is downstream;
 * - a path that reaches a **package root** — anything outside a package's `src/`
 *   that a build, a suite or a workspace reads — is one no test imports, and its
 *   effect is not something the import graph can describe.
 *
 * A documentation change is the one path no unit test reads, and it is ignored
 * rather than widened: `docs/` and `*.md` are not modules, and counting them
 * would widen every run that touches a document.
 */
import { posix } from "node:path";

/** The extensions a module in this tree is written in, in resolution order. */
const EXTENSIONS = [
  "",
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
];

const INDEX_EXTENSIONS = [
  "/index.ts",
  "/index.tsx",
  "/index.mts",
  "/index.js",
  "/index.jsx",
];

const MODULE_FILE = /\.(?:[cm]?[jt]sx?)$/;
export const TEST_FILE = /\.test\.[cm]?[jt]sx?$/;

const BARREL_FILE = /(?:^|\/)index\.[cm]?[jt]sx?$/;
const SUITE_FILE = /(?:^|\/)vitest\.(?:config|setup|shared)\.[cm]?[jt]s$/;
const DOCUMENTATION = /(?:^|\/)docs\/|\.mdx?$/;
const MODULE_SPECIFIER = /^[.@\w][\w./@-]*$/;

/** A directory whose files a test reads without naming them one by one. */
const SHARED_DIRECTORIES = new Set([
  "__fixtures__",
  "__tests__",
  "contract",
  "fixtures",
  "mocks",
  "test",
  "tests",
]);

const FROM_CLAUSE =
  /(?:^|\n)\s*(?:import|export)\b[\s\S]*?\bfrom\s*["']([^"']+)["']/g;
const SIDE_EFFECT_IMPORT = /(?:^|\n)\s*import\s*["']([^"']+)["']/g;
const DYNAMIC_CALL = /\b(?:import|require)\(\s*([^)]*?)\s*\)/g;
const LITERAL_ARGUMENT = /^["'][^"']*["']$/;

/**
 * What one module reads: the specifiers written in it, and whether it carries an
 * import whose target is computed rather than written. A computed target is the
 * one dependency the record cannot hold, so the module that has one is a record
 * the rule refuses to trust.
 */
export const importSpecifiers = (source) => {
  const written = [FROM_CLAUSE, SIDE_EFFECT_IMPORT].flatMap((pattern) =>
    [...source.matchAll(pattern)].map((match) => match[1]),
  );

  const calls = [...source.matchAll(DYNAMIC_CALL)].map((match) => match[1]);
  const literals = calls
    .filter((argument) => LITERAL_ARGUMENT.test(argument))
    .map((argument) => argument.slice(1, -1));

  return {
    specifiers: [...written, ...literals].filter((specifier) =>
      MODULE_SPECIFIER.test(specifier),
    ),
    dynamic: calls.some((argument) => !LITERAL_ARGUMENT.test(argument)),
  };
};

const toPosix = (path) => path.split("\\").join("/");

export const isTestFile = (path) => TEST_FILE.test(path);

export const isModuleFile = (path) => MODULE_FILE.test(path);

const underDirectory = (path, dir) => path.startsWith(`${dir}/`);

/** The package a path sits in, or null when it sits above all of them. */
const packageOf = (packages, path) =>
  packages.find((entry) => underDirectory(path, entry.dir)) ?? null;

/**
 * What a changed path means to a selection.
 *
 * `source` is a module a test may import, `shared` is a path many tests reach
 * without naming, `root` is a path outside every package's `src/` — the package
 * roots and above — and `documentation` is the one kind no test reads.
 */
export const kindOf = (packages, rawPath) => {
  const path = toPosix(rawPath);

  if (BARREL_FILE.test(path) || SUITE_FILE.test(path)) return "shared";
  if (DOCUMENTATION.test(path)) return "documentation";

  const segments = path.split("/");
  if (segments.some((segment) => SHARED_DIRECTORIES.has(segment))) {
    return "shared";
  }

  const entry = packageOf(packages, path);
  if (entry === null || !underDirectory(path, `${entry.dir}/src`)) {
    return "root";
  }

  return "source";
};

const candidate = (files, base) =>
  EXTENSIONS.map((extension) => base + extension).find((path) =>
    files.has(path),
  ) ??
  INDEX_EXTENSIONS.map((extension) => base + extension).find((path) =>
    files.has(path),
  ) ??
  null;

/**
 * Where one specifier lands. A relative path and an alias are files; a bare
 * specifier is a workspace package's export, an external dependency or nothing
 * this tree holds. `missing` is a specifier the record cannot resolve, and it is
 * the answer that widens the selection.
 */
const resolve = ({ from, specifier, files, packages, aliases }) => {
  const alias = aliases.find(({ prefix }) => specifier.startsWith(prefix));

  if (alias !== undefined) {
    const base = posix.join(alias.dir, specifier.slice(alias.prefix.length));
    const path = candidate(files, base);
    return path === null ? { kind: "missing" } : { kind: "file", path };
  }

  if (specifier.startsWith(".")) {
    const base = posix.join(posix.dirname(from), specifier);
    const path = candidate(files, base);
    return path === null ? { kind: "missing" } : { kind: "file", path };
  }

  const entry = packages.find(
    (candidate) =>
      specifier === candidate.name ||
      specifier.startsWith(`${candidate.name}/`),
  );
  if (entry === undefined) return { kind: "external" };

  const subpath =
    specifier === entry.name ? "." : `.${specifier.slice(entry.name.length)}`;
  const target = entry.entries?.[subpath];
  return target === undefined
    ? { kind: "missing" }
    : { kind: "file", path: target };
};

/**
 * The files each unit test reaches, transitively.
 *
 * `sources` maps a repository-relative module to its text and is the record
 * itself: a module the map does not hold (a file this change deleted, a path that
 * is not a module at all) is a record the rule cannot use. `files` is everything
 * the scan saw, which is what a specifier may land on: a module, or a leaf such as
 * a message catalogue. `packages` names the workspace packages and the export each
 * subpath of theirs resolves to, so a bare specifier is a file rather than a
 * guess.
 */
export const dependencyRecords = ({
  sources,
  files = new Set(Object.keys(sources)),
  testFiles,
  packages,
  aliases = [],
}) => {
  const modules = new Set(Object.keys(sources).map(toPosix));
  const known = new Set([...files].map(toPosix));
  const byPath = new Map(
    Object.entries(sources).map(([path, source]) => [toPosix(path), source]),
  );

  const edges = new Map();
  const unreadable = new Set();

  const targetsOf = (path) => {
    if (edges.has(path)) return edges.get(path);

    const source = byPath.get(path);
    const { specifiers, dynamic } = importSpecifiers(source ?? "");
    const targets = specifiers
      .map((specifier) =>
        resolve({ from: path, specifier, files: known, packages, aliases }),
      )
      .filter(({ kind }) => kind !== "external");

    if (dynamic || targets.some(({ kind }) => kind === "missing")) {
      unreadable.add(path);
    }

    const resolved = targets
      .filter(({ kind }) => kind === "file")
      .map(({ path: target }) => target);
    edges.set(path, resolved);
    return resolved;
  };

  const reached = (test) => {
    if (!modules.has(test)) return null;

    const seen = new Set();
    const queue = [test];

    while (queue.length > 0) {
      const path = queue.pop();
      if (seen.has(path)) continue;
      seen.add(path);
      const targets = targetsOf(path);
      if (unreadable.has(path)) return null;
      queue.push(...targets);
    }

    seen.delete(test);
    return [...seen];
  };

  return new Map(
    testFiles.map((test) => [toPosix(test), reached(toPosix(test))]),
  );
};

/** A selection that is every test `records` knows rather than a list of them. */
export const WHOLE_SUITE = "whole suite";

/**
 * The tests a changed-file set selects.
 *
 * `records` is `dependencyRecords`' answer, `modules` is every module the scan
 * read, and `changed` is the diff's own list. A changed test runs itself; a test
 * runs when it reaches a changed source; and every uncertainty the module states
 * widens the answer to every test in `records` rather than to a shorter list.
 */
export const selectTests = ({ packages, changed, records, modules }) => {
  const scanned = new Set([...modules].map(toPosix));
  const sources = [];
  const reasons = [];

  for (const path of changed.map(toPosix).sort()) {
    const kind = kindOf(packages, path);

    if (kind === "documentation") continue;
    if (kind === "shared" || kind === "root") {
      reasons.push({ path, reason: kind });
      continue;
    }
    sources.push(path);
  }

  const widen = (additional) => ({
    scope: WHOLE_SUITE,
    tests: [...records.keys()].sort(),
    reasons: [...reasons, ...additional],
  });

  const noRecord = (paths) =>
    paths.map((path) => ({ path, reason: "no dependency record" }));

  if (reasons.length > 0) return widen([]);

  const nulls = [...records]
    .filter(([, reached]) => reached === null)
    .map(([test]) => test);
  if (nulls.length > 0) return widen(noRecord(nulls));

  const unseen = sources.filter((path) => !scanned.has(path));
  if (unseen.length > 0) return widen(noRecord(unseen));

  const tests = [...records]
    .filter(
      ([test, reached]) =>
        sources.includes(test) ||
        (reached ?? []).some((path) => sources.includes(path)),
    )
    .map(([test]) => test)
    .sort();

  return { scope: "selected", tests, reasons: [] };
};
