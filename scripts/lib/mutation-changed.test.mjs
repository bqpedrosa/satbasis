import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import {
  BUDGET_MS,
  exhausted,
  FAIL_LINE,
  failureLine,
  judge,
  judgePass,
  mutableFiles,
  PASS_LINE,
  reportPath,
  restoreFiles,
  runsFor,
  SURVIVORS_SHOWN,
  snapshotFiles,
} from "./mutation-changed.mjs";
import { selectChanged } from "./mutation-evidence.mjs";

const ENTRY = {
  package: "@zk-sats/core",
  dir: "packages/core",
  slug: "core",
  files: ["src/wallet/thing.ts"],
};

const PACKAGE = {
  package: "@zk-sats/core",
  dir: "packages/core",
  slug: "core",
  include: "^packages/core/src/.*\\.ts$",
  exclude: "^packages/core/src/(contract|fixtures|test)/",
};

const KILLED = { status: "Killed", location: { start: { line: 1 } } };
const SURVIVED = {
  status: "Survived",
  mutatorName: "ConditionalExpression",
  location: { start: { line: 2 } },
};
const UNCOVERED = { status: "NoCoverage", location: { start: { line: 3 } } };

const reportFor = (source, mutants) => ({
  files: { "src/wallet/thing.ts": { source, mutants } },
});

const current = (source) => () => source;

describe("judge", () => {
  it("passes a file whose mutants a test executed, however many survived", () => {
    const source = "export const a = 1;\n";
    const outcome = judge({
      entry: ENTRY,
      files: ENTRY.files,
      report: reportFor(source, [KILLED, SURVIVED]),
      readSource: current(source),
    });

    assert.deepEqual(outcome.lines, [PASS_LINE]);
    assert.deepEqual(outcome.diagnostics, [
      "  survived packages/core/src/wallet/thing.ts:2 (ConditionalExpression)",
    ]);
  });

  it("names at most the shown number of survivors and counts the rest", () => {
    const source = "export const a = 1;\n";
    const survivors = Array.from(
      { length: SURVIVORS_SHOWN + 3 },
      () => SURVIVED,
    );
    const outcome = judge({
      entry: ENTRY,
      files: ENTRY.files,
      report: reportFor(source, survivors),
      readSource: current(source),
    });

    assert.deepEqual(outcome.lines, [PASS_LINE]);
    assert.equal(outcome.diagnostics.length, SURVIVORS_SHOWN + 1);
    assert.match(outcome.diagnostics.at(-1), /and 3 more surviving mutant/);
  });

  it("names a file once however many of its mutants no test executes", () => {
    const source = "export const a = 1;\n";
    const outcome = judge({
      entry: ENTRY,
      files: ENTRY.files,
      report: reportFor(source, [UNCOVERED, KILLED, UNCOVERED]),
      readSource: current(source),
    });

    assert.deepEqual(outcome.lines, [
      failureLine("packages/core", "src/wallet/thing.ts"),
    ]);
    assert.equal(
      outcome.lines[0],
      "FAIL mutation-changed:packages/core/src/wallet/thing.ts",
    );
  });

  it("fails the gate when the run left no report", () => {
    const outcome = judge({
      entry: ENTRY,
      files: ENTRY.files,
      report: null,
      readSource: current("export const a = 1;\n"),
    });

    assert.deepEqual(outcome.lines, [FAIL_LINE]);
  });

  it("fails the gate when the report says nothing about a selected file", () => {
    const outcome = judge({
      entry: ENTRY,
      files: ENTRY.files,
      report: { files: {} },
      readSource: current("export const a = 1;\n"),
    });

    assert.deepEqual(outcome.lines, [FAIL_LINE]);
  });

  it("fails the gate when the report was written from other bytes", () => {
    const outcome = judge({
      entry: ENTRY,
      files: ENTRY.files,
      report: reportFor("export const a = 1;\n", [KILLED]),
      readSource: current("export const a = 2;\n"),
    });

    assert.deepEqual(outcome.lines, [FAIL_LINE]);
  });

  it("does not call a module of the change that declares only types stale", () => {
    const source = "export const a = 1;\n";
    const outcome = judge({
      entry: { ...ENTRY, typeOnly: ["src/wallet/types.ts"] },
      files: ENTRY.files,
      report: {
        files: {
          "src/wallet/thing.ts": { source, mutants: [KILLED] },
          "src/wallet/types.ts": { source: "export const t = 1;\n" },
        },
      },
      readSource: current(source),
    });

    assert.deepEqual(outcome.lines, [PASS_LINE]);
  });

  it("still fails a mutant no test executes in an entry the change no longer mutates", () => {
    const source = "export const a = 1;\n";
    const outcome = judge({
      entry: { ...ENTRY, typeOnly: ["src/wallet/types.ts"] },
      files: ENTRY.files,
      report: {
        files: {
          "src/wallet/thing.ts": { source, mutants: [KILLED] },
          "src/wallet/types.ts": {
            source: "export const t = 1;\n",
            mutants: [UNCOVERED],
          },
        },
      },
      readSource: current(source),
    });

    assert.deepEqual(outcome.lines, [
      failureLine("packages/core", "src/wallet/types.ts"),
    ]);
  });
});

describe("judgePass", () => {
  it("prints nothing when no package was selected", () => {
    const verdict = judgePass([]);

    assert.deepEqual(verdict.lines, []);
    assert.equal(verdict.passed, true);
  });

  it("drops the PASS line when another package failed", () => {
    const passing = { lines: [PASS_LINE], diagnostics: [] };
    const failing = {
      lines: [failureLine("apps/web", "src/lib/thing.ts")],
      diagnostics: ["  survived apps/web/src/lib/other.ts:4 (StringLiteral)"],
    };

    const verdict = judgePass([passing, failing]);

    assert.deepEqual(verdict.lines, [
      "FAIL mutation-changed:apps/web/src/lib/thing.ts",
    ]);
    assert.equal(verdict.passed, false);
  });

  it("prints one PASS line when every selected package passed", () => {
    const verdict = judgePass([
      { lines: [PASS_LINE], diagnostics: [] },
      { lines: [PASS_LINE], diagnostics: [] },
    ]);

    assert.deepEqual(verdict.lines, [PASS_LINE]);
    assert.equal(verdict.passed, true);
  });
});

describe("the runs", () => {
  it("ran the selection with CI's own arguments", () => {
    const runs = runsFor([ENTRY]);

    assert.equal(runs.length, 1);
    assert.deepEqual(runs[0].args, [
      "run",
      "stryker.pull-request.config.json",
      "--mutate",
      "src/wallet/thing.ts",
    ]);
  });

  it("mutates the module with behaviour and not the one that only declares types", () => {
    const reader = (path) =>
      path.endsWith("types.ts")
        ? "export type Thing = string;\n"
        : "export const thing = 1;\n";
    const selected = selectChanged(
      [PACKAGE],
      [
        "packages/core/src/wallet/thing.ts",
        "packages/core/src/wallet/types.ts",
      ],
      reader,
    );

    const runs = runsFor(selected);

    assert.equal(runs.length, 1);
    assert.deepEqual(runs[0].args, [
      "run",
      "stryker.pull-request.config.json",
      "--mutate",
      "src/wallet/thing.ts",
    ]);
  });

  it("is exhausted only once the whole budget has been spent", () => {
    assert.equal(exhausted(BUDGET_MS - 1), false);
    assert.equal(exhausted(BUDGET_MS), true);
  });
});

describe("the snapshot", () => {
  const roots = [];

  const directory = (name) => ({
    name,
    isDirectory: () => true,
  });

  const file = (name) => ({
    name,
    isDirectory: () => false,
  });

  after(() => {
    for (const root of roots) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  const tree = () => {
    const root = mkdtempSync(join(tmpdir(), "mutation-changed-"));
    roots.push(root);
    mkdirSync(join(root, "src"), { recursive: true });
    const path = join(root, "src/thing.ts");
    writeFileSync(path, "export const a = 1;\n");
    return { root, path };
  };

  it("lists every file a run may rewrite, under the directories it never walks", () => {
    const listing = new Map([
      [
        join("packages/core", ""),
        [
          directory("src"),
          directory("node_modules"),
          file("stryker.pull-request.config.json"),
        ],
      ],
      [
        join("packages/core", "src"),
        [file("thing.ts"), file("thing.test.ts"), file("walk.mts")],
      ],
      [join("packages/core", "node_modules"), [file("instrumented.ts")]],
    ]);

    const files = mutableFiles("packages/core", (path) => listing.get(path));

    assert.deepEqual(files.sort(), [
      join("src", "thing.test.ts"),
      join("src", "thing.ts"),
      join("src", "walk.mts"),
    ]);
  });

  it("puts back a file a run instrumented and then died on", () => {
    const { root, path } = tree();
    const io = { read: readFileSync, write: writeFileSync };
    const snapshot = snapshotFiles(root, ["src/thing.ts"], readFileSync);

    const run = () => {
      writeFileSync(path, "// instrumented by the run\n export const a = 1;\n");
      throw new Error("killed");
    };

    assert.throws(run, /killed/);
    assert.deepEqual(restoreFiles(snapshot, io), []);
    assert.equal(readFileSync(path, "utf8"), "export const a = 1;\n");
  });

  it("reports a file a restore could not bring back", () => {
    const { root } = tree();
    const snapshot = snapshotFiles(root, ["src/thing.ts"], readFileSync);

    const unrestored = restoreFiles(snapshot, {
      read: () => Buffer.from("still instrumented\n"),
      write: () => {},
    });

    assert.deepEqual(unrestored, [join(root, "src/thing.ts")]);
  });
});

describe("the report path", () => {
  it("is the path the person's command and CI's gate already read", () => {
    assert.equal(
      reportPath(ENTRY),
      join("packages/core", "reports/mutation/pull-request.json"),
    );
  });
});
