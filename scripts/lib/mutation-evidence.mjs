/**
 * The rules a changed-files mutation report is judged by, with no filesystem
 * or git access, so each one is a unit a test can pin.
 *
 * `scripts/mutation-evidence.mjs` runs all three where a person judges a report,
 * and `scripts/lib/mutation-changed.mjs` judges the on-demand pass
 * `scripts/mutation-changed.mjs` makes. Both read them here, so a report cannot
 * be judged two ways.
 *
 * A module that declares nothing executable is asked for no evidence: Stryker
 * records only the files that produced a mutant, so a type-only module leaves
 * an absence no test could fill. The selection reads the module's own source
 * through a reader the caller injects, and anything the scan cannot account for
 * is behaviour.
 */

/** Where a package's changed-files mutation run writes its report. */
export const REPORT_FILE = "reports/mutation/pull-request.json";

/**
 * The statements through which a module declares a shape and nothing a test
 * could execute. `import` counts whether or not it is type-only: a runtime
 * import emits no mutable node either, and counting it would ask a module for
 * evidence no run can produce.
 */
const TYPE_ONLY_STATEMENTS = [
  /^import(\s|$)/,
  /^export\s+type\b/,
  /^export\s+interface\b/,
  /^export\s*\{/,
  /^export\s*\*/,
  /^type\b/,
  /^interface\b/,
  /^declare\b/,
];

const OPENERS = { "(": ")", "[": "]", "{": "}" };

const QUOTES = new Set(['"', "'", "`"]);

/**
 * The declarations whose `}` ends the statement: none of them takes a trailing
 * semicolon, so waiting for one would read the whole module as unparsable.
 */
const BLOCK_DECLARATION =
  /^(export\s+)?(declare\s+)?(interface|class|module|global|namespace)\b/;

/** The source with its comments and string literals blanked, so no `;` hides in one. */
const withoutLiterals = (source) => {
  const characters = [...source];

  const blank = (from, to) => {
    const stop = Math.min(to, characters.length);
    for (let at = Math.max(from, 0); at < stop; at += 1) {
      if (characters[at] !== "\n") characters[at] = " ";
    }
  };

  let at = 0;
  while (at < characters.length) {
    const character = characters[at];

    if (character === "/" && characters[at + 1] === "/") {
      let end = at;
      while (end < characters.length && characters[end] !== "\n") end += 1;
      blank(at, end);
      at = end;
      continue;
    }

    if (character === "/" && characters[at + 1] === "*") {
      let end = at + 2;
      while (
        end < characters.length &&
        !(characters[end] === "*" && characters[end + 1] === "/")
      ) {
        end += 1;
      }
      blank(at, end + 2);
      at = end + 2;
      continue;
    }

    if (QUOTES.has(character)) {
      let end = at + 1;
      while (end < characters.length) {
        if (characters[end] === "\\") end += 2;
        else if (characters[end] === character) break;
        else end += 1;
      }
      blank(at, end + 1);
      at = end + 1;
      continue;
    }

    at += 1;
  }

  return characters.join("");
};

/**
 * The module's top-level statements, or null when the text is not a run of
 * statements this scan can bracket: a semicolon-terminated statement, or a block
 * declaration ended by its own closing brace. A null answer is read as
 * behaviour, the direction that cannot hide a mutant.
 */
const statements = (code) => {
  const found = [];
  const open = [];
  let current = "";

  const emit = () => {
    const statement = current.trim();
    if (statement !== "") found.push(statement);
    current = "";
  };

  for (const character of code) {
    if (OPENERS[character] !== undefined) {
      open.push(character);
    } else if (character === ")" || character === "]" || character === "}") {
      const opener = open.pop();
      if (opener === undefined || OPENERS[opener] !== character) return null;
    }

    current += character;

    if (open.length === 0 && character === ";") {
      emit();
      continue;
    }

    if (
      open.length === 0 &&
      character === "}" &&
      BLOCK_DECLARATION.test(current.trimStart())
    ) {
      emit();
    }
  }

  if (open.length > 0 || current.trim() !== "") return null;

  return found;
};

/** Whether a module's source declares anything a mutant could rewrite. */
export const declaresBehaviour = (source) => {
  if (typeof source !== "string") return true;

  const found = statements(withoutLiterals(source));
  if (found === null) return true;

  return found.some(
    (statement) =>
      !TYPE_ONLY_STATEMENTS.some((declaration) => declaration.test(statement)),
  );
};

/**
 * The changed source files a package's mutation report must cover, and the ones
 * it cannot: `files` carries the module with behaviour, `typeOnly` the modules
 * that declare nothing executable. A module the reader cannot supply, or one
 * the scan cannot account for, stays in `files`.
 */
export const selectChanged = (
  packages,
  changedPaths,
  readSource = () => null,
) => {
  const selected = [];

  for (const entry of packages) {
    const include = new RegExp(entry.include);
    const exclude =
      entry.exclude === undefined ? null : new RegExp(entry.exclude);
    const candidates = changedPaths
      .map((path) => path.replace(/\\/g, "/"))
      .filter((path) => path.startsWith(`${entry.dir}/`))
      .filter((path) => !/(\.d\.ts|\.test\.tsx?|\.spec\.tsx?)$/.test(path))
      .filter((path) => !/(^|\/)index\.tsx?$/.test(path))
      .filter((path) => include.test(path))
      .filter((path) => exclude === null || !exclude.test(path))
      .map((path) => path.slice(entry.dir.length + 1));

    const typeOnly = candidates.filter(
      (file) => !declaresBehaviour(readSource(`${entry.dir}/${file}`)),
    );
    const files = candidates.filter((file) => !typeOnly.includes(file));

    if (files.length > 0) {
      selected.push({ ...entry, files, typeOnly });
    }
  }

  return selected;
};

/**
 * The files a report records, minus this change's own type-only modules. A
 * module that declares nothing executable leaves no entry for a run to write,
 * so an entry a stale report carries for one says nothing about this tree.
 * `uncoveredMutants` still reads every entry, so a report with a mutant to
 * report keeps its verdict whatever the module now declares.
 */
export const recordedFiles = (report, entry) => {
  const typeOnly = new Set(entry.typeOnly ?? []);
  return Object.keys(report.files ?? {}).filter((file) => !typeOnly.has(file));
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
