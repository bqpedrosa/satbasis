#!/usr/bin/env node
/**
 * The selection-miss measure issue #455 asks for: over the recorded window, would
 * the rule in `scripts/lib/test-selection.mjs` have skipped a test file the full
 * unit suite failed on?
 *
 *     node scripts/selection-miss.mjs [runs-dir]
 *
 * Three inputs, and a run is judged only when all three exist:
 *
 * - the run's changed files, from its `diff.patch`;
 * - its full unit-suite verdict, from the `PASS unit` / `FAIL …` lines its
 *   `evidence/verify-*.log` printed;
 * - this tree's import graph, which is the dependency record the rule reads. The
 *   graph is today's, not the run's, so a changed path today's tree no longer
 *   holds is a missing record and widens the selection — the direction that
 *   cannot flatter the rule.
 *
 * A run the window cannot judge is counted and named rather than dropped, and a
 * window with no failing unit test says so: `0 misses / N judged` over a window
 * that never saw the unit gate fail is not evidence that the rule is safe.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  dependencyRecords,
  isModuleFile,
  isTestFile,
  kindOf,
  selectTests,
  WHOLE_SUITE,
} from "./lib/test-selection.mjs";
import {
  changedPathsInPatch,
  gateOf,
  median,
  unitTestFile,
  verifyVerdict,
} from "./lib/verify-records.mjs";

const RUNS = resolve(process.argv[2] ?? ".factory/runs");
const ROOT = process.cwd();

const readText = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
};

const readJson = (path) => {
  const text = readText(path);
  if (text === null) return null;

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const walk = (dir, found = []) => {
  let entries;
  try {
    entries = readdirSync(join(ROOT, dir), { withFileTypes: true });
  } catch {
    return found;
  }

  for (const entry of entries) {
    const path = dir === "" ? entry.name : `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      if (["coverage", "dist", "reports"].includes(entry.name)) continue;
      walk(path, found);
    } else {
      found.push(path);
    }
  }

  return found;
};

/** A package's export map, so a bare specifier resolves to the file it names. */
const entriesOf = (dir) => {
  const manifest = readJson(join(ROOT, dir, "package.json")) ?? {};
  const exports = manifest.exports ?? {};

  return Object.fromEntries(
    Object.entries(exports).flatMap(([subpath, target]) => {
      const path = typeof target === "string" ? target : target?.default;
      return typeof path === "string"
        ? [[subpath, join(dir, path).split("\\").join("/")]]
        : [];
    }),
  );
};

/** The alias a package's tsconfig declares, as `@/x` → `<dir>/<target>/x`. */
const aliasesOf = (dir) => {
  const config = readJson(join(ROOT, dir, "tsconfig.json"));
  const paths = config?.compilerOptions?.paths ?? {};

  return Object.entries(paths).flatMap(([prefix, targets]) => {
    if (!prefix.endsWith("/*") || !Array.isArray(targets)) return [];
    const [target] = targets;
    if (typeof target !== "string" || !target.endsWith("/*")) return [];

    return [
      {
        prefix: prefix.slice(0, -1),
        dir: join(dir, target.slice(0, -1)).split("\\").join("/"),
      },
    ];
  });
};

const packagesOf = () =>
  readdirSync(ROOT, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() && ["apps", "packages"].includes(entry.name),
    )
    .flatMap((entry) =>
      readdirSync(join(ROOT, entry.name), { withFileTypes: true })
        .filter((child) => child.isDirectory())
        .map((child) => `${entry.name}/${child.name}`),
    )
    .filter((dir) => existsSync(join(ROOT, dir, "package.json")))
    .map((dir) => ({
      dir,
      name: readJson(join(ROOT, dir, "package.json"))?.name ?? dir,
      entries: entriesOf(dir),
      aliases: aliasesOf(dir),
    }));

const evidenceOf = (dir) => {
  const evidence = join(dir, "evidence");
  if (!existsSync(evidence)) return [];

  return readdirSync(evidence)
    .filter((file) => /^verify-.*\.log$/.test(file))
    .sort()
    .map((file) => verifyVerdict(readText(join(evidence, file)) ?? ""));
};

/** Whether a unit failure's file is one the selection asked for. */
const selected = (tests, file) =>
  tests.some((test) => test === file || test.endsWith(`/${file}`));

const percent = (value) =>
  value === null ? "n/a" : `${Math.round(value * 1000) / 10}%`;

const main = () => {
  if (!existsSync(RUNS)) {
    console.error(`no run records at ${RUNS}`);
    return 1;
  }

  const packages = packagesOf();
  const files = packages.flatMap((entry) => walk(entry.dir));
  const modulePaths = files.filter((path) => isModuleFile(path));
  const sources = Object.fromEntries(
    modulePaths.map((path) => [path, readText(join(ROOT, path)) ?? ""]),
  );
  const testFiles = modulePaths.filter((path) => isTestFile(path));
  const records = dependencyRecords({
    sources,
    files,
    testFiles,
    packages,
    aliases: packages.flatMap(({ aliases }) => aliases),
  });

  const ids = readdirSync(RUNS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const judged = [];
  const unjudged = {
    "no diff.patch": 0,
    "no verify log": 0,
    "no unit verdict": 0,
  };
  const widening = new Map();

  for (const id of ids) {
    const dir = join(RUNS, id);
    const patch = readText(join(dir, "diff.patch"));
    const verdicts = evidenceOf(dir);

    if (patch === null) {
      unjudged["no diff.patch"] += 1;
      continue;
    }
    if (verdicts.length === 0) {
      unjudged["no verify log"] += 1;
      continue;
    }

    const unitVerdicts = verdicts.filter(({ passes }) =>
      passes.includes("unit"),
    );
    const unitFailures = verdicts.flatMap(({ failures }) =>
      failures.filter((signature) => gateOf(signature) === "unit"),
    );
    if (unitVerdicts.length === 0 && unitFailures.length === 0) {
      unjudged["no unit verdict"] += 1;
      continue;
    }

    const changed = changedPathsInPatch(patch);
    const selection = selectTests({
      packages,
      changed,
      records,
      modules: modulePaths,
    });

    for (const { reason } of selection.reasons) {
      widening.set(reason, (widening.get(reason) ?? 0) + 1);
    }

    const misses = unitFailures.filter((signature) => {
      const file = unitTestFile(signature);
      return file !== null && !selected(selection.tests, file);
    });

    judged.push({
      id,
      changed: changed.length,
      documentation: changed.every(
        (path) => kindOf(packages, path) === "documentation",
      ),
      scope: selection.scope,
      tests: selection.tests.length,
      failures: unitFailures.length,
      misses: misses.length,
      signatures: misses,
    });
  }

  const total = records.size;
  const skipped = (rows) =>
    percent(
      median(rows.map(({ tests }) => (total === 0 ? 1 : 1 - tests / total))),
    );
  const misses = judged.reduce((sum, row) => sum + row.misses, 0);
  const whole = judged.filter(({ scope }) => scope === WHOLE_SUITE);
  const empty = judged.filter(
    ({ scope, tests }) => scope !== WHOLE_SUITE && tests === 0,
  );
  const subset = judged.filter(
    ({ scope, tests }) => scope !== WHOLE_SUITE && tests > 0,
  );
  const count = (list) => `${list.length} of ${judged.length}`;

  const lines = [
    `runs\t${ids.length}`,
    `unit test files in this tree\t${total}`,
    `judged runs\t${judged.length}`,
    `unjudged\t${
      Object.entries(unjudged)
        .filter(([, number]) => number > 0)
        .map(([reason, number]) => `${reason} ${number}`)
        .join(", ") || "none"
    }`,
    `selection is the whole suite\t${count(whole)}`,
    `widening reasons\t${
      [...widening]
        .sort((left, right) => right[1] - left[1])
        .map(([reason, number]) => `${reason} ${number}`)
        .join(", ") || "none"
    }`,
    `selection is a subset\t${count(subset)}`,
    `selection is empty\t${count(empty)} (documentation only ${
      empty.filter(({ documentation }) => documentation).length
    }, a source no unit test reaches ${
      empty.filter(({ documentation }) => !documentation).length
    })`,
    `median share of unit test files skipped, subset runs\t${skipped(subset)}`,
    `failing unit tests the rule would have skipped\t${misses} of ${judged.length} judged`,
  ];

  console.log(lines.join("\n"));

  if (process.argv.includes("--detail")) {
    console.log("run\tchanged\tscope\tselected\tfailures\tmisses");
    for (const row of judged) {
      console.log(
        [
          row.id,
          row.changed,
          row.scope,
          row.tests,
          row.failures,
          row.misses,
        ].join("\t"),
      );
    }
  }

  if (judged.length > 0 && judged.every(({ failures }) => failures === 0)) {
    console.log(
      "no unit test failed in the judged window: the miss measure has no positive case to catch, so it settles nothing",
    );
  }
};

process.exitCode = main();
