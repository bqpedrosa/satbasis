import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "coverage-changed.mjs");

const SOURCE = "packages/core/src/wallet/thing.ts";
const ARTIFACT = "packages/core/coverage/coverage-final.json";

const roots = [];

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

const INHERITED_GIT_VARIABLES = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_OBJECT_DIRECTORY",
  "GIT_COMMON_DIR",
];

const alone = () => {
  const environment = { ...process.env };
  for (const name of INHERITED_GIT_VARIABLES) delete environment[name];
  return environment;
};

const git = (cwd, args) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: "pipe",
    env: alone(),
  }).trim();

/** A turbo that leaves the artifact the test staged for it. */
const STUB_LEAVES_ARTIFACT = "process.exit(0);\n";

/** A turbo that produces the artifact from the staged copy, as a cache miss does. */
const STUB_PRODUCES_ARTIFACT = `
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
mkdirSync(join(root, "packages/core/coverage"), { recursive: true });
copyFileSync(
  join(root, ".fixture", "coverage-final.json"),
  join(root, "packages/core/coverage/coverage-final.json"),
);
`;

/** A turbo whose suite run fails. */
const STUB_FAILS = 'console.error("DryRunExecutor failed"); process.exit(1);\n';

/**
 * A repository with one commit, a stub turbo and a change the gate judges. The
 * artifact is a report keyed by absolute path, which is what vitest writes.
 */
const repository = ({
  committed,
  changed = {},
  stub = STUB_LEAVES_ARTIFACT,
}) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "coverage-changed-")));
  roots.push(root);

  const write = (name, source) => {
    mkdirSync(join(root, dirname(name)), { recursive: true });
    writeFileSync(join(root, name), source);
  };

  write(".gitignore", "node_modules/\ncoverage/\n.fixture/\n");
  write("package.json", JSON.stringify({ name: "fixture", private: true }));
  write(
    "node_modules/turbo/package.json",
    JSON.stringify({
      name: "turbo",
      version: "0.0.0",
      bin: { turbo: "./stub.mjs" },
    }),
  );
  write("node_modules/turbo/stub.mjs", stub);
  for (const [name, source] of Object.entries(committed)) write(name, source);

  git(root, ["init", "-q", "-b", "main"]);
  git(root, ["add", "-A"]);
  git(root, [
    "-c",
    "user.email=test@example.com",
    "-c",
    "user.name=test",
    "commit",
    "-qm",
    "base",
  ]);
  const base = git(root, ["rev-parse", "HEAD"]);
  for (const [name, source] of Object.entries(changed)) write(name, source);

  return { root, base, write };
};

/** An istanbul report for one file: `statements` is [line, count] pairs. */
const coverageOf = (root, { file = SOURCE, statements = [] } = {}) => ({
  [join(root, file)]: {
    statementMap: Object.fromEntries(
      statements.map(([line], index) => [
        String(index),
        { start: { line, column: 0 }, end: { line, column: 0 } },
      ]),
    ),
    s: Object.fromEntries(
      statements.map(([, count], index) => [String(index), count]),
    ),
  },
});

const run = (root, args = []) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...args], {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
      env: alone(),
    });
    return { code: 0, stdout, stderr: "" };
  } catch (error) {
    return {
      code: error.status ?? 1,
      stdout: String(error.stdout ?? ""),
      stderr: String(error.stderr ?? ""),
    };
  }
};

describe("the gate", () => {
  it("fails a changed line no test executes, naming the line", () => {
    const { root, base, write } = repository({
      committed: { [SOURCE]: "export const a = 1;\n" },
      changed: { [SOURCE]: "export const a = 2;\n" },
    });
    write(ARTIFACT, JSON.stringify(coverageOf(root, { statements: [[1, 0]] })));

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.equal(
      result.stdout.trim(),
      "FAIL coverage-changed:packages/core/src/wallet/thing.ts:1",
    );
  });

  it("passes with exactly one line when every changed line executes", () => {
    const { root, base, write } = repository({
      committed: { [SOURCE]: "export const a = 1;\n" },
      changed: { [SOURCE]: "export const a = 2;\n" },
    });
    write(ARTIFACT, JSON.stringify(coverageOf(root, { statements: [[1, 3]] })));

    const result = run(root, [base]);

    assert.equal(result.code, 0);
    assert.equal(result.stdout, "PASS coverage-changed\n");
  });

  it("prints nothing when the change touches no judged source", () => {
    const { root, base } = repository({
      committed: { [SOURCE]: "export const a = 1;\n" },
      changed: { "docs/notes.md": "a note\n" },
    });

    const result = run(root, [base]);

    assert.equal(result.code, 0);
    assert.equal(result.stdout, "");
  });

  it("does not fail a judged file the artifact does not carry", () => {
    const { root, base, write } = repository({
      committed: {
        [SOURCE]: "export const a = 1;\n",
        "packages/core/src/wallet/other.ts": "export const b = 1;\n",
      },
      changed: {
        "packages/core/src/wallet/other.ts": "export const b = 2;\n",
      },
    });
    write(ARTIFACT, JSON.stringify(coverageOf(root, { statements: [[1, 3]] })));

    const result = run(root, [base]);

    assert.equal(result.code, 0);
    assert.equal(result.stdout, "PASS coverage-changed\n");
  });

  it("fails with no line when a judged package left no artifact", () => {
    const { root, base } = repository({
      committed: { [SOURCE]: "export const a = 1;\n" },
      changed: { [SOURCE]: "export const a = 2;\n" },
    });

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.equal(
      result.stdout.trim().split("\n").at(-1),
      "FAIL coverage-changed",
    );
    assert.match(result.stdout, /no readable coverage artifact/);
  });

  it("runs the suites once to produce an artifact that is not there", () => {
    const { root, base, write } = repository({
      committed: { [SOURCE]: "export const a = 1;\n" },
      changed: { [SOURCE]: "export const a = 2;\n" },
      stub: STUB_PRODUCES_ARTIFACT,
    });
    write(
      ".fixture/coverage-final.json",
      JSON.stringify(coverageOf(root, { statements: [[1, 1]] })),
    );

    const result = run(root, [base]);

    assert.equal(result.code, 0);
    assert.equal(result.stdout, "PASS coverage-changed\n");
  });

  it("fails with no line when the suites did not finish", () => {
    const { root, base } = repository({
      committed: { [SOURCE]: "export const a = 1;\n" },
      changed: { [SOURCE]: "export const a = 2;\n" },
      stub: STUB_FAILS,
    });

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.match(`${result.stdout}${result.stderr}`, /DryRunExecutor failed/);
    assert.equal(
      result.stdout.trim().split("\n").at(-1),
      "FAIL coverage-changed",
    );
  });

  it("fails with no line when the tree has no base to read against", () => {
    const { root } = repository({
      committed: { [SOURCE]: "export const a = 1;\n" },
      changed: { [SOURCE]: "export const a = 2;\n" },
    });

    const result = run(root);

    assert.equal(result.code, 1);
    assert.equal(
      result.stdout.trim().split("\n").at(-1),
      "FAIL coverage-changed",
    );
    assert.match(result.stdout, /cannot find a merge base/);
  });

  it("judges every line of a file the change adds", () => {
    const { root, base, write } = repository({
      committed: { "README.md": "# fixture\n" },
    });
    write("packages/core/src/wallet/new.ts", "export const a = 1;\n");
    write(
      ARTIFACT,
      JSON.stringify(
        coverageOf(root, {
          file: "packages/core/src/wallet/new.ts",
          statements: [[1, 0]],
        }),
      ),
    );

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.equal(
      result.stdout.trim(),
      "FAIL coverage-changed:packages/core/src/wallet/new.ts:1",
    );
  });
});
