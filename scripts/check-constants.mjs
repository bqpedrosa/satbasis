#!/usr/bin/env node
// Enforces the constant-naming rule CONTRIBUTING.md §4.4 states, so it is
// caught by `pnpm lint` instead of surfacing as a review finding. Biome's
// naming convention selects by declaration kind, modifier and scope only, so
// it cannot tell a static array from a client or a repository declared with
// `const`; this inspects the initializer instead.
//
// It treats an array, `as const`, `Object.freeze` or a primitive literal as a
// constant, and a computed or otherwise non-literal initializer, a multi-line
// annotation, a function, a Zod schema, a client and an app/router instance as
// `camelCase`. Its verdict is the finding: a review does not restate it or
// extend it. `pnpm test:scripts` pins the shapes it accepts and rejects, and
// `pnpm check:constants` runs it alone.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

const DEFAULT_ROOTS = ["apps", "packages", "scripts"];
const ROOTS = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_ROOTS;
const SOURCE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
];
const DECLARATION_FILE = /\.d\.[cm]?ts$/;

// Names a framework requires to stay camelCase, so the rule cannot reach them
// even when the value is static.
const RESERVED_NAMES = new Set([
  "dynamic",
  "dynamicParams",
  "experimental_ppr",
  "fetchCache",
  "maxDuration",
  "metadata",
  "preferredRegion",
  "revalidate",
  "runtime",
  "viewport",
]);

const CONSTANT_CASE = /^[A-Z][A-Z0-9_]*$/;
const MODULE_CONST =
  /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)(?:\s*:\s*[^=\n]+)?\s*=\s*/gm;
const NUMBER =
  /^-?(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.[\d_]+)?(?:[eE][+-]?\d+)?)n?/;
const PRIMITIVE = /^(?:true|false|null|undefined|NaN|Infinity)\b/;
// Only `as const`, or nothing, may follow the literal on its line.
const LINE_TAIL = /^[ \t]*(?:as\s+const)?[ \t]*;?[ \t]*(?:\n|$)/;
const AS_CONST_TAIL = /^[ \t]*as\s+const[ \t]*;?[ \t]*(?:\n|$)/;
const FROZEN_CALL = "Object.freeze(";
// An array that is later mutated is an accumulator, not static data.
const MUTATING_METHODS =
  "push|pop|shift|unshift|splice|sort|reverse|fill|copyWithin";

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

const isDirectory = (dir) => {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
};

const walk = (dir) => {
  const files = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) {
      continue;
    }

    const full = join(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...walk(full));
    } else if (SOURCE_EXTENSIONS.includes(extname(entry.name))) {
      files.push(full);
    }
  }

  return files;
};

const toPosix = (file) => file.split(sep).join("/");

const escapeExpression = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isMutated = (source, name) =>
  new RegExp(
    `\\b${escapeExpression(name)}\\.(?:${MUTATING_METHODS})\\s*\\(`,
  ).test(source);

// Blanks comments while keeping every offset, so declaration indices stay
// aligned with the source they came from.
const withoutComments = (source) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "))
    .replace(
      /(^|[^:])\/\/[^\n]*/g,
      (match, prefix) => prefix + " ".repeat(match.length - prefix.length),
    );

// Index of the bracket closing the one at `start`, or -1.
const matchingBracket = (source, start) => {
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
      if (char === quote) {
        quote = null;
      }
      index += 1;
      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      quote = char;
    } else if (char === "{" || char === "[" || char === "(") {
      depth += 1;
    } else if (char === "}" || char === "]" || char === ")") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }

    index += 1;
  }

  return -1;
};

// Index just past the string starting at `start`, or -1. A template with an
// interpolation is computed, so it does not count.
const endOfString = (source, start) => {
  const quote = source[start];
  let index = start + 1;

  while (index < source.length) {
    const char = source[index];

    if (char === "\\") {
      index += 2;
      continue;
    }
    if (quote === "`" && char === "$" && source[index + 1] === "{") {
      return -1;
    }
    if (char === quote) {
      return index + 1;
    }
    index += 1;
  }

  return -1;
};

const lineTail = (source, index) => {
  const end = source.indexOf("\n", index);

  return LINE_TAIL.test(source.slice(index, end === -1 ? undefined : end));
};

const staticKind = (source, start) => {
  const char = source[start];

  if (char === undefined) {
    return null;
  }

  if (char === "[") {
    const close = matchingBracket(source, start);

    return close !== -1 && lineTail(source, close + 1) ? "array literal" : null;
  }

  if (char === "{") {
    const close = matchingBracket(source, start);

    return close !== -1 && AS_CONST_TAIL.test(source.slice(close + 1))
      ? "value frozen with `as const`"
      : null;
  }

  if (char === '"' || char === "'" || char === "`") {
    const end = endOfString(source, start);

    return end !== -1 && lineTail(source, end) ? "string literal" : null;
  }

  const number = source.slice(start).match(NUMBER);

  if (number !== null) {
    return lineTail(source, start + number[0].length) ? "number literal" : null;
  }

  const primitive = source.slice(start).match(PRIMITIVE);

  if (primitive !== null) {
    return lineTail(source, start + primitive[0].length)
      ? "primitive literal"
      : null;
  }

  if (source.startsWith(FROZEN_CALL, start)) {
    const argument = start + FROZEN_CALL.length;
    const open = source[argument];

    if (open !== "{" && open !== "[") {
      return null;
    }

    const close = matchingBracket(source, argument);

    if (close === -1) {
      return null;
    }

    const paren = source.slice(close + 1).match(/^(?:\s*as\s+const)?\s*\)/);

    return paren !== null && lineTail(source, close + 1 + paren[0].length)
      ? "frozen object"
      : null;
  }

  return null;
};

const violations = [];
const files = ROOTS.flatMap((root) =>
  isDirectory(root) ? walk(resolve(root)) : [],
);

for (const file of files) {
  if (DECLARATION_FILE.test(file)) {
    continue;
  }

  const source = read(file);

  if (source === null) {
    continue;
  }

  const text = withoutComments(source);

  for (const match of text.matchAll(MODULE_CONST)) {
    const name = match[1];

    if (CONSTANT_CASE.test(name) || RESERVED_NAMES.has(name)) {
      continue;
    }

    const start = (match.index ?? 0) + match[0].length;
    const kind = staticKind(text, start);

    if (kind === null || (kind === "array literal" && isMutated(text, name))) {
      continue;
    }

    const line = text.slice(0, match.index).split("\n").length;

    violations.push({ file, line, name, kind });
  }
}

if (violations.length > 0) {
  for (const violation of violations) {
    process.stderr.write(
      `constants: ${toPosix(relative(process.cwd(), violation.file))}:${violation.line} ${violation.name} holds a ${violation.kind}; use SCREAMING_SNAKE_CASE (§4.4)\n`,
    );
  }

  process.stderr.write(`\nconstants: ${violations.length} violation(s)\n`);
  process.exit(1);
}

process.stdout.write(
  `constants: checked ${files.length} file(s), no violations\n`,
);
