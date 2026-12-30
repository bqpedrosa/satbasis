#!/usr/bin/env node
// Enforces CONTRIBUTING.md §8.5's mechanical criteria shape: every criterion
// row names exactly one verifier kind and the proof that kind requires. A
// missing run id or criteria file is nothing to judge and prints nothing.
// Semantic traceability stays with review. Pinned by
// scripts/check-criteria.test.mjs.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";

const RUNS = ".factory/runs";
const KINDS = new Set(["unit", "typecheck", "integration", "review"]);
const CRITERION_ID = /^C\d+[A-Za-z]?$/;
const SEPARATOR_CELL = /^:?-{3,}:?$/;
const TEST_FILE = /\.(?:test|spec)\.[A-Za-z0-9]+$/;
const PLAYWRIGHT_DIR = "apps/web/playwright/";
const PATH_SEGMENT = "(?:[A-Za-z0-9_.@+-]+|\\([A-Za-z0-9_.@+-]+\\))";
const PATH_LIKE = new RegExp(
  `(?:${PATH_SEGMENT}/)+${PATH_SEGMENT}\\.[A-Za-z0-9]+`,
  "g",
);
const BACKTICK = /`([^`\n]+)`/g;
const ROOT_FILE = /^[A-Za-z0-9_.@+-]+\.[A-Za-z][A-Za-z0-9]*$/;
const SOURCE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
]);
const SKIP_DIRECTORIES = new Set([
  "node_modules",
  "dist",
  "build",
  "coverage",
  "playwright-report",
  "test-results",
]);
const NON_TITLE_CHAIN = new Set([
  "describe",
  "configure",
  "use",
  "beforeAll",
  "beforeEach",
  "afterAll",
  "afterEach",
  "extend",
  "setTimeout",
  "step",
]);
const SLOT = /\$\{[^}]*\}|\$[A-Za-z_][A-Za-z0-9_]*/g;
const DECLARATION =
  /\b(?:const|let|var|function|class|type|interface|enum|namespace|declare)\s+/;

const cellsOf = (line) => {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|")) return null;

  const cells = [];
  let current = "";

  for (let index = 0; index < trimmed.length; index += 1) {
    const char = trimmed[index];

    if (char === "\\" && trimmed[index + 1] === "|") {
      current += "|";
      index += 1;
    } else if (char === "|") {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);

  if (cells[0].trim() === "") cells.shift();
  if (cells.length > 0 && cells.at(-1).trim() === "") cells.pop();

  return cells.map((cell) => cell.trim());
};

const parseRows = (source) => {
  const rows = [];
  let criterionIndex = 1;
  let verifiedIndex = -1;

  for (const line of source.split(/\r?\n/)) {
    const cells = cellsOf(line);
    if (cells === null || cells.length === 0) continue;
    if (cells.every((cell) => SEPARATOR_CELL.test(cell))) continue;

    const verifiedHeader = cells.findIndex((cell) =>
      /^verified\s+by$/i.test(cell),
    );
    if (verifiedHeader !== -1) {
      verifiedIndex = verifiedHeader;
      const criterionHeader = cells.findIndex((cell) =>
        /^(?:criterion|criterion text)$/i.test(cell),
      );
      criterionIndex = criterionHeader === -1 ? 1 : criterionHeader;
      continue;
    }

    if (!CRITERION_ID.test(cells[0] ?? "")) continue;

    const verifiedCellIndex =
      verifiedIndex === -1 ? cells.length - 1 : verifiedIndex;
    rows.push({
      id: cells[0],
      criterion: cells[criterionIndex] ?? "",
      verifiedBy: cells[verifiedCellIndex] ?? "",
    });
  }

  return rows;
};

const cleanPath = (token) =>
  token
    .replace(/^[`'"([\]]+/, "")
    .replace(/[.,;:`'")\]]+$/, "")
    .replace(/^\.\//, "");

const pathsOf = (text) => {
  const paths = new Set();

  for (const match of text.matchAll(PATH_LIKE)) {
    const path = cleanPath(match[0]);
    if (path !== "") paths.add(path);
  }

  for (const match of text.matchAll(BACKTICK)) {
    const token = match[1].trim();
    if (token === "" || /\s/.test(token)) continue;
    if (!token.includes("/") && !ROOT_FILE.test(token)) continue;
    const path = cleanPath(token);
    if (path !== "") paths.add(path);
  }

  return [...paths];
};

const testPathsOf = (text) =>
  pathsOf(text).filter(
    (path) => TEST_FILE.test(path) || path.startsWith(PLAYWRIGHT_DIR),
  );

const quotedStrings = (text, quote) => {
  const strings = [];

  for (let index = 0; index < text.length; index += 1) {
    if (text[index] !== quote) continue;
    if (quote === "'") {
      if (index > 0 && /[A-Za-z0-9_]/.test(text[index - 1])) continue;
      if (text[index + 1] === "s" && !/[A-Za-z]/.test(text[index + 2] ?? "")) {
        continue;
      }
    }

    let value = "";
    let cursor = index + 1;
    let closed = false;

    for (; cursor < text.length; cursor += 1) {
      const char = text[cursor];

      if (char === "\\") {
        value += text[cursor + 1] ?? "";
        cursor += 1;
      } else if (char === quote) {
        closed = true;
        break;
      } else {
        value += char;
      }
    }

    if (closed) {
      strings.push(value);
      index = cursor;
    }
  }

  return strings;
};

const quotedTitlesOf = (text) => [
  ...quotedStrings(text, '"'),
  ...quotedStrings(text, "'"),
];

const matchingParen = (source, start) => {
  let depth = 0;
  let index = start;
  let quote = null;

  while (index < source.length) {
    const char = source[index];

    if (quote !== null) {
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === quote) quote = null;
      index += 1;
      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      quote = char;
    } else if (char === "/" && source[index + 1] === "/") {
      const end = source.indexOf("\n", index + 2);
      if (end === -1) return -1;
      index = end;
      continue;
    } else if (char === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      if (end === -1) return -1;
      index = end + 1;
      continue;
    } else if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
      if (depth === 0) return index;
    }

    index += 1;
  }

  return -1;
};

const matchingBrace = (source, start) => {
  let depth = 0;
  let index = start;
  let quote = null;

  while (index < source.length) {
    const char = source[index];

    if (quote !== null) {
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === quote) quote = null;
      index += 1;
      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      quote = char;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }

    index += 1;
  }

  return -1;
};

const parseStringLiteral = (source, start) => {
  const quote = source[start];
  if (quote !== '"' && quote !== "'" && quote !== "`") return null;

  let value = "";
  let index = start + 1;

  while (index < source.length) {
    const char = source[index];

    if (char === "\\") {
      const next = source[index + 1] ?? "";
      if (next === "n") value += "\n";
      else if (next === "t") value += "\t";
      else if (next === "r") value += "\r";
      else value += next;
      index += 2;
      continue;
    }

    if (char === quote) {
      return { value, end: index + 1 };
    }

    if (quote === "`" && char === "$" && source[index + 1] === "{") {
      const end = matchingBrace(source, index + 1);
      if (end === -1) return null;
      value += source.slice(index, end + 1);
      index = end + 1;
      continue;
    }

    if (quote !== "`" && (char === "\n" || char === "\r")) return null;

    value += char;
    index += 1;
  }

  return null;
};

const firstArgumentString = (source, start, end) => {
  let index = start;

  while (index < end && /\s/.test(source[index])) index += 1;

  if (source[index] === "<") {
    const close = source.indexOf(">", index + 1);
    if (close !== -1 && close < end) {
      index = close + 1;
      while (index < end && /\s/.test(source[index])) index += 1;
    }
  }

  const literal = parseStringLiteral(source, index);
  if (literal === null || literal.end > end) return null;
  return literal.value;
};

const parseTestCall = (source, start) => {
  let index = start;
  let skipped = false;

  while (index < source.length) {
    while (index < source.length && /\s/.test(source[index])) index += 1;

    if (source[index] === ".") {
      index += 1;
      while (index < source.length && /\s/.test(source[index])) index += 1;
      let name = "";
      while (index < source.length && /[\w$]/.test(source[index])) {
        name += source[index];
        index += 1;
      }
      if (name === "") return { title: null, end: null, skipped };
      if (NON_TITLE_CHAIN.has(name)) skipped = true;
      continue;
    }

    if (source[index] === "(") {
      const end = matchingParen(source, index);
      if (end === -1) return { title: null, end: null, skipped };

      let next = end + 1;
      while (next < source.length && /\s/.test(source[next])) next += 1;

      if (source[next] === "." || source[next] === "(") {
        index = next;
        continue;
      }

      if (skipped) return { title: null, end, skipped: true };
      return {
        title: firstArgumentString(source, index + 1, end),
        end,
        skipped: false,
      };
    }

    return { title: null, end: null, skipped };
  }

  return { title: null, end: null, skipped };
};

const declaredTitles = (source) => {
  const titles = [];
  let index = 0;

  while (index < source.length) {
    const char = source[index];

    if (char === "/" && source[index + 1] === "/") {
      const end = source.indexOf("\n", index + 2);
      index = end === -1 ? source.length : end;
      continue;
    }
    if (char === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end === -1 ? source.length : end + 2;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      const literal = parseStringLiteral(source, index);
      index = literal === null ? source.length : literal.end;
      continue;
    }

    if (/[A-Za-z_$]/.test(char)) {
      let end = index + 1;
      while (end < source.length && /[\w$]/.test(source[end])) end += 1;
      const word = source.slice(index, end);
      const previous = source[index - 1] ?? "";

      if (
        (word === "it" || word === "test") &&
        previous !== "." &&
        previous !== "$" &&
        !/[A-Za-z0-9_]/.test(previous)
      ) {
        const call = parseTestCall(source, end);
        if (call.title !== null) titles.push(call.title);
        if (call.skipped) {
          index = end;
          continue;
        }
        if (call.end !== null) {
          index = call.end;
          continue;
        }
      }

      index = end;
      continue;
    }

    index += 1;
  }

  return titles;
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const titlePattern = (declared) => {
  let pattern = "^";
  let last = 0;

  for (const match of declared.matchAll(SLOT)) {
    pattern += `${escapeRegex(declared.slice(last, match.index))}.*`;
    last = match.index + match[0].length;
  }

  pattern += `${escapeRegex(declared.slice(last))}$`;
  return new RegExp(pattern, "s");
};

const titleMatches = (declared, candidate) => {
  if (declared === candidate) return true;
  return titlePattern(declared).test(candidate);
};

const existsFile = (root, path) => {
  try {
    return statSync(resolve(root, path)).isFile();
  } catch {
    return false;
  }
};

const existsPath = (root, path) => existsSync(resolve(root, path));

const declarationCandidatesOf = (text) => {
  const candidates = new Set();
  const tokensOf = (value) => {
    for (const match of value.matchAll(/[A-Za-z_$][\w$]*/g)) {
      const token = match[0];
      if (token.length > 1) candidates.add(token);
    }
  };

  for (const match of text.matchAll(BACKTICK)) tokensOf(match[1]);
  for (const match of text.matchAll(
    /\b(?:[A-Z][A-Z0-9_]+|[A-Z][a-z][A-Za-z0-9]*|[a-z][a-z0-9]+[A-Z][A-Za-z0-9]*)\b/g,
  )) {
    tokensOf(match[0]);
  }

  return [...candidates];
};

const walkSources = (dir, files) => {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.name.startsWith(".") || SKIP_DIRECTORIES.has(entry.name)) {
      continue;
    }

    const full = join(dir, entry.name);

    if (entry.isDirectory()) {
      walkSources(full, files);
    } else if (SOURCE_EXTENSIONS.has(extname(entry.name))) {
      files.push(full);
    }
  }
};

const makeContext = (root) => {
  const titlesByFile = new Map();
  const sources = [];
  let walked = false;

  const titlesOf = (path) => {
    if (!titlesByFile.has(path)) {
      try {
        titlesByFile.set(
          path,
          declaredTitles(readFileSync(resolve(root, path), "utf8")),
        );
      } catch {
        titlesByFile.set(path, null);
      }
    }
    return titlesByFile.get(path);
  };

  const allSources = () => {
    if (!walked) {
      walked = true;
      walkSources(root, sources);
    }
    return sources;
  };

  const declarationExists = (name) => {
    const pattern = new RegExp(`${DECLARATION.source}${escapeRegex(name)}\\b`);
    for (const file of allSources()) {
      try {
        if (pattern.test(readFileSync(file, "utf8"))) return true;
      } catch {
        // An unreadable file does not declare anything this check can see.
      }
    }
    return false;
  };

  return { root, titlesOf, declarationExists };
};

const causesForUnit = (row, context) => {
  const causes = [];
  const testPaths = testPathsOf(row.criterion);

  if (testPaths.length === 0) {
    causes.push("names no test file path");
  }

  const existing = [];
  for (const path of testPaths) {
    if (existsFile(context.root, path)) {
      existing.push(path);
    } else {
      causes.push(`test file does not exist: ${path}`);
    }
  }

  const quotes = quotedTitlesOf(row.criterion);
  if (quotes.length === 0) {
    causes.push("names no quoted test title");
    return causes;
  }

  if (existing.length === 0) return causes;

  let matched = false;
  for (const path of existing) {
    const titles = context.titlesOf(path);
    if (titles === null) {
      causes.push(`cannot read test file: ${path}`);
      continue;
    }
    if (
      quotes.some((quote) => titles.some((title) => titleMatches(title, quote)))
    ) {
      matched = true;
      break;
    }
  }

  if (!matched && !causes.some((cause) => cause.startsWith("cannot read"))) {
    causes.push(`quoted title is not declared in ${existing.join(", ")}`);
  }

  return causes;
};

const causesForTypecheck = (row, context) => {
  const paths = pathsOf(row.criterion);
  if (paths.some((path) => existsPath(context.root, path))) return [];

  const declarations = declarationCandidatesOf(row.criterion);
  if (declarations.some((name) => context.declarationExists(name))) return [];

  if (paths.length > 0) {
    return [`declaration or file path does not exist: ${paths.join(", ")}`];
  }
  return ["names no existing declaration or file path"];
};

const causesForReview = (row, context) => {
  const paths = pathsOf(row.criterion);
  if (paths.some((path) => existsPath(context.root, path))) return [];
  if (/\bdiff\b/i.test(row.criterion)) return [];

  if (paths.length > 0) {
    return [`file path does not exist: ${paths.join(", ")}`];
  }
  return ["names no existing file path or diff target"];
};

const causesFor = (row, context) => {
  const kind = row.verifiedBy.trim().toLowerCase();

  if (!KINDS.has(kind)) {
    const found = row.verifiedBy.trim();
    return [
      `Verified by must be exactly one of unit, typecheck, integration, review; found ${
        found === "" ? "an empty cell" : `"${found}"`
      }`,
    ];
  }

  if (kind === "unit" || kind === "integration") {
    return causesForUnit(row, context);
  }
  if (kind === "typecheck") return causesForTypecheck(row, context);
  return causesForReview(row, context);
};

const main = () => {
  const runId = process.argv[2];

  if (runId === undefined || runId === "" || runId === "no-run-id") {
    return 0;
  }

  const criteriaPath = join(process.cwd(), RUNS, runId, "criteria.md");
  if (!existsSync(criteriaPath)) return 0;

  let source;
  try {
    source = readFileSync(criteriaPath, "utf8");
  } catch {
    console.log("FAIL criteria");
    console.log(`cause: cannot read ${RUNS}/${runId}/criteria.md`);
    return 1;
  }

  const context = makeContext(process.cwd());
  const rows = parseRows(source);
  let failed = false;

  for (const row of rows) {
    const causes = causesFor(row, context);
    if (causes.length === 0) continue;

    console.log(`FAIL criteria:${row.id}`);
    for (const cause of causes) console.log(`cause: ${cause}`);
    failed = true;
  }

  if (failed) return 1;

  console.log("PASS criteria");
  return 0;
};

process.exitCode = main();
