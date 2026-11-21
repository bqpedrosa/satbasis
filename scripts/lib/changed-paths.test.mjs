import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  changedLines,
  changedPaths,
  mergeBase,
  resolveBase,
} from "./changed-paths.mjs";

const roots = [];

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

// A git hook hands its children a GIT_DIR naming the repository being pushed, so a
// fixture that inherits it commits into the caller's repository. The fixture's git
// sees only the repository the fixture made.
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

// A hook's environment is not the fixture's, and `alone()` cannot reach the module
// under test: `mergeBase()` calls git with the inherited environment, so with a
// hook's GIT_DIR it asks the caller's repository instead of the fixture one and the
// cases below pass or fail depending on where the caller was standing. Git exports
// GIT_DIR to a hook run from a linked worktree and not from a normal checkout, so
// this file passed from one and failed from the other (zk-sats#351). Dropping them
// from this process covers both the fixture's git and the module's.
for (const name of INHERITED_GIT_VARIABLES) delete process.env[name];

/** A repository whose history a test can shape one commit at a time. */
const repository = () => {
  const root = mkdtempSync(join(tmpdir(), "changed-paths-"));
  roots.push(root);

  const run = (args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
      env: alone(),
    }).trim();

  run(["init", "-q", "-b", "main"]);
  run(["config", "user.email", "test@example.com"]);
  run(["config", "user.name", "test"]);

  const write = (name, source) => {
    mkdirSync(join(root, dirname(name)), { recursive: true });
    writeFileSync(join(root, name), source);
  };

  const commit = (message) => {
    run(["add", "-A"]);
    run(["commit", "-qm", message]);
    return run(["rev-parse", "HEAD"]);
  };

  return { root, run, write, commit };
};

/** Runs a test body from inside the fixture, restoring the caller's directory. */
const inside = (root, body) => {
  const previous = process.cwd();
  process.chdir(root);
  try {
    return body();
  } finally {
    process.chdir(previous);
  }
};

describe("changedPaths", () => {
  it("reads the working tree: a tracked edit and an untracked file, no deletion", () => {
    const tree = repository();
    tree.write("src/a.ts", "export const a = 1;\n");
    tree.write("src/gone.ts", "export const gone = 1;\n");
    tree.write(".gitignore", "*.log\n");
    const base = tree.commit("base");

    tree.write("src/a.ts", "export const a = 2;\n");
    rmSync(join(tree.root, "src/gone.ts"));
    tree.write("src/new.ts", "export const added = 1;\n");
    tree.write("debug.log", "ignored\n");

    const changed = inside(tree.root, () => changedPaths(base));

    assert.deepEqual(changed.sort(), ["src/a.ts", "src/new.ts"]);
  });
});

describe("changedLines", () => {
  it("reads the new-side lines of each hunk, and none for a hunk that only removes", () => {
    const tree = repository();
    tree.write("src/a.ts", "one\ntwo\nthree\n");
    const base = tree.commit("base");

    tree.write("src/a.ts", "one\ntwo changed\nthree\nfour\n");

    const changed = inside(tree.root, () => changedLines(base, ["src/a.ts"]));

    assert.deepEqual(changed, { "src/a.ts": [2, 4] });
  });

  it("counts no line for a tracked file whose change only removes", () => {
    const tree = repository();
    tree.write("src/a.ts", "one\ntwo\nthree\n");
    const base = tree.commit("base");

    tree.write("src/a.ts", "one\nthree\n");

    const changed = inside(tree.root, () => changedLines(base, ["src/a.ts"]));

    assert.deepEqual(changed, {});
  });

  it("counts every line of an untracked file", () => {
    const tree = repository();
    tree.write("src/a.ts", "one\n");
    const base = tree.commit("base");

    tree.write("src/new.ts", "export const a = 1;\nexport const b = 2;\n");

    const changed = inside(tree.root, () => changedLines(base, ["src/new.ts"]));

    assert.deepEqual(changed, { "src/new.ts": [1, 2] });
  });
});

describe("mergeBase", () => {
  it("prefers the origin/master it shares with HEAD over the local master", () => {
    const tree = repository();
    tree.write("src/a.ts", "export const a = 1;\n");
    const base = tree.commit("base");
    tree.write("src/a.ts", "export const a = 2;\n");
    const upstream = tree.commit("one");
    tree.write("src/a.ts", "export const a = 3;\n");
    tree.commit("two");
    tree.run(["branch", "master", base]);
    tree.run(["update-ref", "refs/remotes/origin/master", upstream]);

    assert.equal(inside(tree.root, mergeBase), upstream);
  });

  it("falls back to master when there is no origin/master", () => {
    const tree = repository();
    tree.write("src/a.ts", "export const a = 1;\n");
    const base = tree.commit("base");
    tree.write("src/a.ts", "export const a = 2;\n");
    tree.commit("one");
    tree.run(["branch", "master", base]);

    assert.equal(inside(tree.root, mergeBase), base);
  });

  it("refuses a tree with no master to read against", () => {
    const tree = repository();
    tree.write("src/a.ts", "export const a = 1;\n");
    tree.commit("base");

    assert.throws(
      () => inside(tree.root, mergeBase),
      /cannot find a merge base with master/,
    );
  });
});

describe("resolveBase", () => {
  it("takes an explicit base without asking git for one", () => {
    const root = mkdtempSync(join(tmpdir(), "changed-paths-no-repository-"));
    roots.push(root);

    assert.equal(
      inside(root, () => resolveBase("0123456789abcdef")),
      "0123456789abcdef",
    );
  });
});

// Git exports GIT_DIR to a hook run from a linked worktree, which is where a run
// pushes from. The child is this file run the way that hook runs it: the same suite,
// with the environment a normal checkout does not have. It excludes this case by name
// so that the run cannot recurse into itself.
const SELF = "passes with the GIT_DIR a linked worktree's hook exports";

describe("under a worktree hook", () => {
  it(SELF, () => {
    const file = fileURLToPath(import.meta.url);
    const gitDir = execFileSync("git", ["rev-parse", "--absolute-git-dir"], {
      cwd: dirname(file),
      encoding: "utf8",
      stdio: "pipe",
    }).trim();

    execFileSync(
      process.execPath,
      ["--test", `--test-name-pattern=^(?!${SELF})`, file],
      {
        cwd: dirname(file),
        encoding: "utf8",
        stdio: "pipe",
        env: { ...process.env, GIT_DIR: gitDir },
      },
    );
  });
});
