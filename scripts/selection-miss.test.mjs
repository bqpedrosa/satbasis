import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./selection-miss.mjs", import.meta.url));

const created = [];

const write = (root, path, text) => {
  const target = join(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
};

/**
 * A tree with one package whose two modules have a test each, and a runs
 * directory whose one run changed `b.ts` and, when `failure` names it, failed a
 * unit test.
 */
const fixture = ({
  changed = "packages/core/src/b.ts",
  failure = null,
} = {}) => {
  const root = mkdtempSync(join(tmpdir(), "selection-miss-"));
  created.push(root);

  write(
    root,
    "packages/core/package.json",
    JSON.stringify({
      name: "@satbasis/core",
      exports: { ".": "./src/index.ts" },
    }),
  );
  write(
    root,
    "packages/core/src/index.ts",
    'export * from "./a";\nexport * from "./b";\n',
  );
  write(root, "packages/core/src/a.ts", "export const a = 1;\n");
  write(
    root,
    "packages/core/src/a.test.ts",
    'import { a } from "./a";\nexport const tested = a;\n',
  );
  write(root, "packages/core/src/b.ts", "export const b = 1;\n");
  write(
    root,
    "packages/core/src/b.test.ts",
    'import { b } from "./b";\nexport const tested = b;\n',
  );

  const runs = join(root, "runs");
  write(
    root,
    "runs/one/diff.patch",
    `diff --git a/${changed} b/${changed}\nindex 111..222 100644\n--- a/${changed}\n+++ b/${changed}\n@@ -1 +1 @@\n-old\n+new\n`,
  );
  write(
    root,
    "runs/one/evidence/verify-1.log",
    [
      "PASS lint",
      "PASS typecheck",
      failure === null ? "PASS unit" : `FAIL ${failure} > case > fails`,
      "",
    ].join("\n"),
  );

  return { root, runs };
};

const measure = ({ root, runs }) =>
  spawnSync(process.execPath, [SCRIPT, runs], { cwd: root, encoding: "utf8" });

const value = (output, label) => {
  const line = output
    .split("\n")
    .find((candidate) => candidate.startsWith(`${label}\t`));

  return line === undefined ? null : line.slice(label.length + 1);
};

after(() => {
  for (const root of created) rmSync(root, { recursive: true, force: true });
});

describe("selection-miss", () => {
  it("counts a unit failure on a file the selection skipped as a miss", () => {
    const { stdout } = measure(fixture({ failure: "src/a.test.ts" }));

    assert.equal(
      value(stdout, "failing unit tests the rule would have skipped"),
      "1 of 1 judged",
    );
    assert.equal(value(stdout, "selection is a subset"), "1 of 1");
    assert.equal(value(stdout, "judged runs"), "1");
  });

  it("counts no miss when the failing file is one the selection asked for", () => {
    const { stdout } = measure(fixture({ failure: "src/b.test.ts" }));

    assert.equal(
      value(stdout, "failing unit tests the rule would have skipped"),
      "0 of 1 judged",
    );
  });

  it("says the window settles nothing when no unit test failed in it", () => {
    const { stdout } = measure(fixture());

    assert.equal(
      value(stdout, "failing unit tests the rule would have skipped"),
      "0 of 1 judged",
    );
    assert.match(stdout, /the miss measure has no positive case to catch/);
  });

  it("names the runs the window cannot judge instead of dropping them", () => {
    const { root, runs } = fixture();
    write(root, "runs/two/status.json", "{}\n");

    const { stdout } = measure({ root, runs });

    assert.equal(value(stdout, "judged runs"), "1");
    assert.equal(value(stdout, "unjudged"), "no diff.patch 1");
  });

  it("selects nothing for a documentation change, because no unit test reads one", () => {
    const { stdout } = measure(
      fixture({ changed: "docs/agents/adr/0019-the-record.md" }),
    );

    assert.equal(value(stdout, "selection is a subset"), "0 of 1");
    assert.equal(
      value(stdout, "selection is empty"),
      "1 of 1 (documentation only 1, a source no unit test reaches 0)",
    );
  });
});
