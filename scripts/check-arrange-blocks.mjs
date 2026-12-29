#!/usr/bin/env node

/**
 * A test file's repeated arrange block, decided against the helper that already
 * performs it (§8.4 Helpers). A block is a maximal run of four or more
 * consecutive non-blank lines that appears at three or more sites once
 * indentation and spacing are normalised — §8.4's threshold, and this script's
 * own floor, not `check-duplication`'s eight.
 *
 * Steps are compared, not lines: a line naming a locator, or asserting on one,
 * is a step, and every literal other than the locator's own first argument is
 * erased, so a block that passes `"Ledger"` where the helper takes `label`
 * still pairs with it. A same-file `const name = async (…) => {…}` call is read
 * through once, so a block written with the file's own helpers pairs with the
 * helper that performs those steps inline. A block of five or more steps may
 * leave one step unmatched, because a helper may do more than the block and the
 * block may assert something the helper does not.
 *
 * Scope: test files under `apps/` and `packages/`, outside the path classes
 * `NOT_JUDGED` skips — §4.11 enumerates them — where the repetition stays the
 * review's. Production source, mocks, fixtures
 * and the vendored primitives stay `check-duplication`'s carve-out (§4.11), and
 * the helper modules are read for their bodies, never judged. A repetition no
 * helper performs writes no finding and is not counted — creating that helper is
 * the review's, because "Prefer clarity over DRY" is a reading of the test and
 * not a line.
 *
 * The counts declared for the tree's own blocks (`TREE_BLOCKS`) are a ratchet:
 * a change fails where it adds a copy and not where the debt it inherits is
 * already counted, and a block at its declared count writes no finding. The
 * check needs no git base, so it decides the same thing in CI's shallow
 * checkout. What stays with the review: whether a helper is the right
 * abstraction, whether a repaired test's existing block should be extracted,
 * and whether the repeated lines assert the right thing. `pnpm test:scripts`
 * pins the shapes it accepts and rejects, and `pnpm check:arrange-blocks` runs
 * it alone.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const DEFAULT_ROOTS = ["apps", "packages"];
const args = process.argv.slice(2);
const ROOTS = args.filter((arg) => !arg.startsWith("--"));
const COUNTS_FLAG = args.find((arg) => arg.startsWith("--counts="));
const DECLARED =
  COUNTS_FLAG === undefined
    ? 0
    : Number.parseInt(COUNTS_FLAG.slice("--counts=".length), 10);
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const HELPER_FILE = /-helpers\.[cm]?[jt]sx?$/;
const NOT_JUDGED = /\/mocks\/|\/fixtures\/|\/components\/ui\/|\/src\/test\//;
const HELPER_BODY =
  /^export const ([A-Za-z_$][\w$]*) = async \(([\s\S]*?)\n\};/gm;
const LOCAL_BODY = /^const ([A-Za-z_$][\w$]*) = async \(([\s\S]*?)\n\};/gm;
const LOCATOR =
  /\.getBy(TestId|Role|Text|Label|Placeholder|AltText)\(\s*(?:"([^"]*)"|'([^']*)')/;
const ACTION = /\.(\w+)\s*\(/g;
const MATCHER = /\.(to[A-Z]\w*)\s*\(/;

/**
 * How many consecutive lines repeat before it is a seam rather than a style:
 * §8.4's four, at §8.4's third copy. `check-duplication`'s eight is not
 * inherited — ADR-0011 measured the review's cases as four lines, three times.
 */
const MIN_LINES = 4;
const MIN_SITES = 3;

/**
 * A block contributing fewer steps than this names no helper: a third copy of
 * one or two steps is not a seam this rule reaches. A block of five or more
 * steps may leave one unmatched, so a helper that does more than the block, and
 * a block that asserts what the helper does not, still pair.
 */
const MIN_STEPS = 3;
const MIN_STEPS_FOR_MISS = 5;
const ALLOWED_MISSES = 1;

/**
 * The blocks the tree already carries, keyed by their first four normalised
 * lines, with the number of copies each holds. This is a ratchet, not a
 * licence: the numbers may only go down, and the change that fixes a block
 * lowers its entry. A block no entry names is declared zero. `--counts` overrides
 * the entry-less default, so the check's own test can prove the ceiling without
 * copying the tree.
 */
const TREE_BLOCKS = [
  {
    copies: 4,
    key: [
      "await openAddFlow(page);",
      'await chooseIntake(page, "Wallet descriptor");',
      'await page.getByTestId("source-label-input").fill("Ledger");',
      'await page.getByTestId("wallet-descriptor-input").fill(ZPUB);',
    ].join("\n"),
  },
  {
    copies: 3,
    key: [
      'await page.getByTestId("strike-csv-submit").click();',
      'await expect(page.getByTestId("sources-import-report")).toBeVisible();',
      "await expandImportReports(page);",
      'await expect(page.getByTestId("report-counts")).toContainText("5 imported");',
    ].join("\n"),
  },
  {
    copies: 3,
    key: [
      "page,",
      "}) => {",
      "await page.setViewportSize({ width: 1280, height: 720 });",
      'await gotoSettled(page, "/sources");',
    ].join("\n"),
  },
  {
    copies: 3,
    key: [
      'await gotoSettled(page, "/sources");',
      "await openAddFlow(page);",
      'await chooseIntake(page, "Strike statements");',
      'await addStatement(page, "statement.csv", STRIKE_CSV_STATEMENT);',
    ].join("\n"),
  },
];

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

  return files.sort();
};

const toPosix = (file) => file.split(sep).join("/");

const withoutComments = (source) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "))
    .replace(
      /(^|[^:])\/\/[^\n]*/g,
      (match, prefix) => prefix + " ".repeat(match.length - prefix.length),
    );

/** Indentation and spacing are not what a copy shares. */
const normalize = (line) => line.trim().replace(/\s+/g, " ");

const linesOf = (file) => {
  const source = read(file);

  if (source === null) {
    return [];
  }

  const path = toPosix(relative(resolve(), file));

  return withoutComments(source)
    .split(/\r?\n/)
    .map((text, index) => ({ path, line: index + 1, text: normalize(text) }))
    .filter((row) => row.text !== "");
};

/** A line's step: the locator it names and the action or matcher applied. */
const stepOf = (text) => {
  const locator = LOCATOR.exec(text);

  if (locator !== null) {
    const after = text.slice(locator.index + locator[0].length);
    const action = [...after.matchAll(ACTION)]
      .map((match) => match[1])
      .find((name) => name !== "name");

    return `getBy${locator[1]}:${locator[2] ?? locator[3]}:${action ?? "?"}`;
  }

  const matcher = MATCHER.exec(text);

  if (text.startsWith("expect(") && matcher !== null) {
    const subject = text
      .slice("expect(".length, text.indexOf(")"))
      .replace(/"[^"]*"|'[^']*'/g, "@")
      .replace(/\s+/g, "");

    return `expect:${subject}:${matcher[1]}`;
  }

  return null;
};

const localHelpers = (source) => {
  const helpers = new Map();

  for (const match of withoutComments(source).matchAll(LOCAL_BODY)) {
    helpers.set(match[1], stepsOf(match[2].split(/\r?\n/)));
  }

  return helpers;
};

const stepsOf = (rows, helpers) => {
  const steps = [];

  for (const text of rows) {
    const call = /^(?:await\s+)?([A-Za-z_$][\w$]*)\s*\(/.exec(text);

    if (call !== null && helpers?.has(call[1])) {
      steps.push(...helpers.get(call[1]));
      continue;
    }

    const step = stepOf(text);

    if (step !== null) {
      steps.push(step);
    }
  }

  return steps;
};

const helperIndex = (file) => {
  const source = read(file);
  const helpers = source === null ? new Map() : localHelpers(source);
  const path = toPosix(relative(resolve(), file));
  const found = [];

  if (source === null) {
    return found;
  }

  for (const match of withoutComments(source).matchAll(HELPER_BODY)) {
    const steps = stepsOf(match[2].split(/\r?\n/), helpers);

    if (steps.length < MIN_STEPS) {
      continue;
    }

    found.push({
      path,
      name: match[1],
      line: source.slice(0, match.index).split("\n").length,
      steps,
    });
  }

  return found;
};

/** The windows that appear at three or more sites, as start indices. */
const repeatedWindows = (lines) => {
  const windows = new Map();

  for (let start = 0; start + MIN_LINES <= lines.length; start += 1) {
    const key = lines
      .slice(start, start + MIN_LINES)
      .map((row) => row.text)
      .join("\n");
    const starts = windows.get(key);

    if (starts === undefined) {
      windows.set(key, [start]);
    } else {
      starts.push(start);
    }
  }

  return [...windows.values()].filter((starts) => starts.length >= MIN_SITES);
};

/** How far every site keeps matching the first one, one file at a time. */
const maximalLength = (starts, lines) => {
  const first = starts[0];
  let length = MIN_LINES;

  while (true) {
    const next = lines[first + length];

    if (next === undefined) {
      return length;
    }

    const shared = starts.every((start) => {
      const row = lines[start + length];

      return (
        row !== undefined &&
        row.path === lines[start].path &&
        row.text === next.text
      );
    });

    if (!shared) {
      return length;
    }

    length += 1;
  }
};

const blocksOf = (lines) => {
  const claimed = new Set();
  const blocks = [];
  const candidates = repeatedWindows(lines)
    .map((starts) => ({ starts, length: maximalLength(starts, lines) }))
    .sort(
      (one, other) =>
        other.length - one.length ||
        other.starts.length - one.starts.length ||
        one.starts[0] - other.starts[0],
    );

  for (const candidate of candidates) {
    if (claimed.has(candidate.starts[0])) {
      continue;
    }

    for (const start of candidate.starts) {
      for (let offset = 0; offset < candidate.length; offset += 1) {
        claimed.add(start + offset);
      }
    }

    blocks.push(candidate);
  }

  return blocks;
};

const missesIn = (haystack, needle, allowed) => {
  let misses = 0;
  let index = 0;

  for (const step of needle) {
    const at = haystack.indexOf(step, index);

    if (at === -1) {
      misses += 1;

      if (misses > allowed) {
        return null;
      }

      continue;
    }

    index = at + 1;
  }

  return misses;
};

const helperFor = (steps, helpers) => {
  if (steps.length < MIN_STEPS) {
    return null;
  }

  const allowed = steps.length >= MIN_STEPS_FOR_MISS ? ALLOWED_MISSES : 0;
  let best = null;

  for (const helper of helpers) {
    const misses = missesIn(helper.steps, steps, allowed);

    if (misses === null) {
      continue;
    }

    if (
      best === null ||
      misses < best.misses ||
      (misses === best.misses &&
        helper.steps.length < best.helper.steps.length) ||
      (misses === best.misses &&
        helper.steps.length === best.helper.steps.length &&
        `${helper.path}:${helper.name}` <
          `${best.helper.path}:${best.helper.name}`)
    ) {
      best = { helper, misses };
    }
  }

  return best === null ? null : best.helper;
};

const declaredFor = (key) => {
  const entry = TREE_BLOCKS.find((candidate) => candidate.key === key);

  return entry === undefined ? DECLARED : entry.copies;
};

const roots = (ROOTS.length === 0 ? DEFAULT_ROOTS : ROOTS).filter(isDirectory);
const files = roots.flatMap(walk);
const judged = files.filter((file) => {
  if (!TEST_FILE.test(file)) {
    return false;
  }

  return !NOT_JUDGED.test(toPosix(relative(resolve(), file)));
});
const helpers = files
  .filter((file) => {
    const path = toPosix(relative(resolve(), file));

    return HELPER_FILE.test(file) || path.includes("/src/test/");
  })
  .flatMap(helperIndex);
const locals = new Map();
const lines = [];

for (const file of judged) {
  locals.set(
    toPosix(relative(resolve(), file)),
    localHelpers(read(file) ?? ""),
  );
  lines.push(...linesOf(file));
}

const backed = [];
const refused = [];

for (const block of blocksOf(lines)) {
  const first = lines[block.starts[0]];
  const steps = stepsOf(
    lines
      .slice(block.starts[0], block.starts[0] + block.length)
      .map((row) => row.text),
    locals.get(first.path),
  );
  const helper = helperFor(steps, helpers);

  if (helper === null) {
    continue;
  }

  const key = lines
    .slice(block.starts[0], block.starts[0] + MIN_LINES)
    .map((row) => row.text)
    .join("\n");
  const declared = declaredFor(key);
  const sites = block.starts.map(
    (start) => `${lines[start].path}:${lines[start].line}`,
  );
  const entry = {
    copies: sites.length,
    declared,
    key,
    length: block.length,
    sites,
    helper,
  };

  backed.push(entry);

  if (sites.length > declared) {
    refused.push(entry);
  }
}

if (refused.length > 0) {
  for (const block of refused) {
    process.stderr.write(
      `arrange-blocks: ${block.sites.join(" and ")} repeat ${block.length} lines at ${block.copies} copies, ${block.declared} declared; use ${block.helper.name} at ${block.helper.path}:${block.helper.line} (§8.4)\n`,
    );
  }

  process.stderr.write(
    `\narrange-blocks: ${refused.length} block(s) repeat where a helper already performs them\n`,
  );
  process.exit(1);
}

process.stdout.write(
  `arrange-blocks: checked ${judged.length} file(s), ${backed.length} helper-backed block(s) at ${backed
    .map((block) => `${block.copies}/${block.declared}`)
    .join(", ")} copies/declared\n`,
);
