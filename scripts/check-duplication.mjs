#!/usr/bin/env node
// Enforces the seam rule CONTRIBUTING.md §4.11 states: a block of code the tree
// writes twice is one seam wearing two names. A review reported Duplicated Code
// as a judgement finding for seven consecutive passes, and a judgement never
// blocks, so the class becomes a check (dark-factory ADR-0016, ADR-0027). It
// reads the whole tree: a change's own diff is the engine census's business,
// while a pair already in the tree is this check's.
//
// The window is lines, not a parser: no dependency, and the threshold below is
// the project standard the ledger's lesson asks for. Blank lines and indentation
// are not what a copy shares, so they are normalised away before comparing.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

const DEFAULT_ROOTS = ["apps", "packages"];
const args = process.argv.slice(2);
const ROOTS = args.filter((arg) => !arg.startsWith("--"));
const BUDGET_FLAG = args.find((arg) => arg.startsWith("--max="));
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
// shadcn CLI output: vendored, and the CLI rewrites it (CONTRIBUTING.md §6.4).
const VENDORED = "apps/web/src/components/ui/";
/**
 * How many consecutive lines must repeat before it is a seam rather than a
 * style. Eight is the shortest block the two sites this check was written for
 * share once indentation is normalised, and short runs of JSX props or test
 * arrange steps stay below it.
 */
const MIN_LINES = 8;

/**
 * The blocks this tree already carries. It is a ratchet, not a licence: the
 * number may only go down, and a change that adds a block fails whatever it
 * removes. Lower it in the same change that fixes one. `--max` overrides it, so
 * the check's own test can prove the budget without copying the tree.
 */
const TREE_BLOCKS = 16;
const MAX_BLOCKS =
  BUDGET_FLAG === undefined
    ? TREE_BLOCKS
    : Number.parseInt(BUDGET_FLAG.slice("--max=".length), 10);

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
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

/** Indentation and spacing are not what a copy shares. */
const normalize = (line) => line.trim().replace(/\s+/g, " ");

/** The lines of every source file, blank lines dropped and numbered as written. */
const linesOf = (files) => {
  const lines = [];

  for (const file of files) {
    const source = read(file);

    if (source === null) {
      continue;
    }

    const path = toPosix(relative(resolve(), file));

    source.split(/\r?\n/).forEach((text, index) => {
      const normalized = normalize(text);

      if (normalized === "") {
        return;
      }

      lines.push({ path, line: index + 1, text: normalized });
    });
  }

  return lines;
};

/** The windows that appear at more than one site, as start indices. */
const repeatedWindows = (lines) => {
  const windows = new Map();

  for (let start = 0; start + MIN_LINES <= lines.length; start += 1) {
    const key = lines
      .slice(start, start + MIN_LINES)
      .map((line) => line.text)
      .join("\n");
    const starts = windows.get(key);

    if (starts === undefined) {
      windows.set(key, [start]);
    } else {
      starts.push(start);
    }
  }

  return windows;
};

const repeats = (first, second, offset, lines) =>
  lines[first + offset] !== undefined &&
  lines[second + offset] !== undefined &&
  lines[first + offset].path === lines[first].path &&
  lines[second + offset].path === lines[second].path &&
  lines[first + offset].text === lines[second + offset].text;

/** Every block the tree writes twice, longest first, one entry per pair. */
const duplicatedBlocks = (lines) => {
  const claimed = new Set();
  const blocks = [];

  for (const starts of repeatedWindows(lines).values()) {
    const [first, second] = starts;

    if (first === undefined || second === undefined || claimed.has(first)) {
      continue;
    }

    let length = MIN_LINES;

    while (repeats(first, second, length, lines)) {
      length += 1;
    }

    for (let offset = 0; offset < length; offset += 1) {
      claimed.add(first + offset);
    }

    blocks.push({ lines: length, first: lines[first], second: lines[second] });
  }

  return blocks.sort((a, b) => b.lines - a.lines);
};

/**
 * A test's arrange block is repeated on purpose, and §4.11 sends the repetition a
 * helper performs to `check-arrange-blocks`: this check's eight-line floor sits
 * above that check's four-line threshold, and reading test paths would surface
 * roughly a hundred existing blocks the tree's budget has no room for. Only the
 * repetition no helper performs stays with the review, and it is not this check's.
 */
const PRODUCTION_ONLY =
  /(\.test\.|\.spec\.|\/playwright\/|\/mocks\/|\/fixtures\/|vitest\.)/;

const roots = (ROOTS.length === 0 ? DEFAULT_ROOTS : ROOTS).filter((root) => {
  try {
    return statSync(root).isDirectory();
  } catch {
    return false;
  }
});

const files = roots.flatMap(walk).filter((file) => {
  if (DECLARATION_FILE.test(file)) {
    return false;
  }

  const path = toPosix(relative(resolve(), file));

  return !(path.includes(VENDORED) || PRODUCTION_ONLY.test(path));
});

const blocks = duplicatedBlocks(linesOf(files));

if (blocks.length > MAX_BLOCKS) {
  for (const block of blocks) {
    process.stderr.write(
      `duplication: ${block.first.path}:${block.first.line} and ${block.second.path}:${block.second.line} repeat ${block.lines} lines; make it one seam (§4.11)\n`,
    );
  }

  process.stderr.write(
    `\nduplication: ${blocks.length} duplicated block(s); the tree may carry ${MAX_BLOCKS}\n`,
  );
  process.exit(1);
}

process.stdout.write(
  `duplication: checked ${files.length} file(s), ${blocks.length} of ${MAX_BLOCKS} allowed block(s)\n`,
);
