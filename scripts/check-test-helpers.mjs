#!/usr/bin/env node

/**
 * A top-level test declaration a change touches that also appears in a second
 * test file (§8.4 Helpers). It reads the diff from the merge base with master,
 * or the explicit `--base <ref>`, so duplicates wholly in untouched lines stay
 * outside it. A test's non-identical repetition and whether a helper is the
 * right abstraction stay with review. Pinned by scripts/check-test-helpers.test.mjs.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import {
  changedLines,
  changedPaths,
  resolveBase,
} from "./lib/changed-paths.mjs";

const DEFAULT_ROOTS = ["apps", "packages"];
const BASE_FLAG = "--base";
const args = process.argv.slice(2);
const roots = [];
let explicitBase;
let hasBaseFlag = false;

for (let index = 0; index < args.length; index += 1) {
  const argument = args[index];

  if (argument === BASE_FLAG) {
    hasBaseFlag = true;
    explicitBase = args[index + 1];
    index += 1;
    continue;
  }

  if (argument.startsWith(`${BASE_FLAG}=`)) {
    hasBaseFlag = true;
    explicitBase = argument.slice(BASE_FLAG.length + 1);
    continue;
  }

  if (!argument.startsWith("--")) {
    roots.push(argument);
  }
}

const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const HELPER_FILE = /-helpers\.[cm]?[jt]sx?$/;
const NOT_JUDGED =
  /\/mocks\/|\/fixtures\/|\/components\/ui\/|\/src\/test\/|^scripts\//;
const DECLARATION =
  /^(?:export\s+)?(?:async\s+)?(?:const|let|var|function|class|type|interface|enum)\b/;
const NAME =
  /^(?:export\s+)?(?:async\s+)?(?:const|let|var|function|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/;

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
    } else {
      files.push(full);
    }
  }

  return files;
};

const toPosix = (file) => file.split(sep).join("/");

const judged = (path) =>
  TEST_FILE.test(path) && !HELPER_FILE.test(path) && !NOT_JUDGED.test(path);

const withoutComments = (source) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "))
    .replace(
      /(^|[^:])\/\/[^\n]*/g,
      (match, prefix) => prefix + " ".repeat(match.length - prefix.length),
    );

const normalize = (line) => line.trim().replace(/\s+/g, " ");

const bracketDelta = (line, state) => {
  let delta = 0;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];

    if (state.quote !== null) {
      if (char === "\\") {
        index += 1;
        continue;
      }

      if (char === state.quote) {
        state.quote = null;
      }

      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      state.quote = char;
      continue;
    }

    if (char === "{" || char === "(" || char === "[") {
      delta += 1;
    } else if (char === "}" || char === ")" || char === "]") {
      delta -= 1;
    } else if (char === "/" && line[index + 1] === "/") {
      break;
    }
  }

  return delta;
};

const declarationsOf = (source, path) => {
  const lines = withoutComments(source).split(/\r?\n/);
  const declarations = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const topLevel = line.length > 0 && line === line.trimStart();

    if (!topLevel || !DECLARATION.test(line)) {
      index += 1;
      continue;
    }

    const startLine = index + 1;
    const collected = [];
    const state = { quote: null };
    let depth = 0;
    let endLine = startLine;

    while (index < lines.length) {
      const current = lines[index];

      collected.push(current);
      depth += bracketDelta(current, state);
      endLine = index + 1;
      index += 1;

      const trimmed = current.trim();

      if (depth <= 0 && (trimmed.endsWith(";") || trimmed.endsWith("}"))) {
        break;
      }
    }

    const normalized = collected.map(normalize).filter((text) => text !== "");

    if (normalized.length < 2) {
      continue;
    }

    const first = normalized[0];
    const named = NAME.exec(first);

    declarations.push({
      path,
      name: named === null ? null : named[1],
      key: normalized.join("\n"),
      first,
      startLine,
      endLine,
    });
  }

  return declarations;
};

if (hasBaseFlag && (explicitBase === undefined || explicitBase === "")) {
  process.stderr.write(
    "test-helpers: base-ref failure: --base needs a ref to read\n",
  );
  process.exit(1);
}

let base;
let touchedPaths;

try {
  base = hasBaseFlag ? resolveBase(explicitBase) : resolveBase();
  touchedPaths = changedPaths(base).filter((path) => judged(path));
} catch (error) {
  const detail =
    typeof error?.stderr === "string" && error.stderr.trim() !== ""
      ? error.stderr.trim()
      : error?.message;
  const baseName = hasBaseFlag
    ? `\`${explicitBase}\``
    : "from the merge base with origin/master or master";

  process.stderr.write(
    `test-helpers: base-ref failure: cannot read base ${baseName}: ${detail}\n`,
  );
  process.exit(1);
}

const changed = new Map();
let changedByFile;

try {
  changedByFile = changedLines(base, touchedPaths);
} catch (error) {
  const detail =
    typeof error?.stderr === "string" && error.stderr.trim() !== ""
      ? error.stderr.trim()
      : error?.message;

  process.stderr.write(
    `test-helpers: base-ref failure: cannot read lines changed against \`${base}\`: ${detail}\n`,
  );
  process.exit(1);
}

for (const [path, lineNumbers] of Object.entries(changedByFile)) {
  changed.set(path, new Set(lineNumbers));
}

const selectedRoots = (roots.length === 0 ? DEFAULT_ROOTS : roots).filter(
  isDirectory,
);
const files = selectedRoots
  .flatMap(walk)
  .map((file) => toPosix(relative(resolve(), file)))
  .filter(judged);

const declarations = [];

for (const path of files) {
  const source = read(path);

  if (source === null) {
    continue;
  }

  for (const declaration of declarationsOf(source, path)) {
    const lines = changed.get(path);
    declaration.touched =
      lines !== undefined &&
      [...lines].some(
        (line) => line >= declaration.startLine && line <= declaration.endLine,
      );
    declarations.push(declaration);
  }
}

const byKey = new Map();

for (const declaration of declarations) {
  const existing = byKey.get(declaration.key);

  if (existing === undefined) {
    byKey.set(declaration.key, [declaration]);
  } else {
    existing.push(declaration);
  }
}

const refused = [];
const seen = new Set();
let touched = 0;

for (const declaration of declarations) {
  if (!declaration.touched) {
    continue;
  }

  touched += 1;

  for (const other of byKey.get(declaration.key) ?? []) {
    if (other.path === declaration.path) {
      continue;
    }

    const [first, second] =
      `${declaration.path}:${declaration.startLine}` <
      `${other.path}:${other.startLine}`
        ? [declaration, other]
        : [other, declaration];
    const key = `${first.path}\0${first.startLine}\0${second.path}\0${second.startLine}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    refused.push({ first, second });
  }
}

if (refused.length > 0) {
  for (const { first, second } of refused) {
    const label =
      first.name === null
        ? `\`${first.first}\``
        : `\`${first.name}\` (\`${first.first}\`)`;

    process.stderr.write(
      `test-helpers: ${first.path}:${first.startLine} and ${second.path}:${second.startLine} duplicate the top-level declaration ${label}; move it to src/test/ or a shared *-helpers.ts module and import it (§8.4)\n`,
    );
  }

  process.stderr.write(
    `\ntest-helpers: ${refused.length} duplicate declaration pair(s) refused\n`,
  );
  process.exit(1);
}

process.stdout.write(
  `test-helpers: checked ${files.length} file(s), ${touched} touched declaration(s), no duplicate across test files\n`,
);
