import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-duplication.mjs",
);

const roots = [];

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

/** The shortest run the check refuses once the tree's budget is spent. */
const BLOCK = [
  "const first = await load(account);",
  "if (first === null) {",
  '  throw new Error("no account");',
  "}",
  "const second = await load(first.id);",
  "const total = second.reduce((sum, row) => sum + row.value, 0);",
  "await save(total);",
  "return total;",
];

const writeTree = (files) => {
  const root = mkdtempSync(join(tmpdir(), "check-duplication-"));
  roots.push(root);

  for (const [name, source] of Object.entries(files)) {
    mkdirSync(join(root, dirname(name)), { recursive: true });
    writeFileSync(join(root, name), source);
  }

  return root;
};

const source = (lines, indent = "") =>
  `${lines.map((line) => `${indent}${line}`).join("\n")}\n`;

const run = (root, ...flags) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, root, ...flags], {
      stdio: "pipe",
      encoding: "utf8",
    });

    return { status: 0, output: stdout };
  } catch (error) {
    return {
      status: error.status,
      output: `${error.stdout ?? ""}${error.stderr ?? ""}`,
    };
  }
};

describe("check-duplication", () => {
  it("fails on a planted clone, naming both sites", () => {
    const root = writeTree({
      "apps/web/src/a.ts": source(BLOCK),
      "apps/web/src/b.ts": source(BLOCK),
    });

    const result = run(root, "--max=0");

    assert.equal(result.status, 1);
    assert.match(result.output, /apps\/web\/src\/a\.ts:1/);
    assert.match(result.output, /apps\/web\/src\/b\.ts:1/);
    assert.match(result.output, /repeat 8 lines/);
  });

  it("passes a tree with no repeated block", () => {
    const root = writeTree({
      "apps/web/src/a.ts": source(BLOCK),
      "apps/web/src/b.ts": source(["export const b = 1;"]),
    });

    assert.equal(run(root, "--max=0").status, 0);
  });

  it("indentation does not hide a copy", () => {
    const root = writeTree({
      "apps/api/src/a.ts": source(BLOCK),
      "apps/api/src/b.ts": source(BLOCK, "    "),
    });

    assert.equal(run(root, "--max=0").status, 1);
  });

  it("a run shorter than eight lines is a style, not a seam", () => {
    const short = BLOCK.slice(0, 7);
    const root = writeTree({
      "packages/core/src/a.ts": source(short),
      "packages/core/src/b.ts": source(short),
    });

    assert.equal(run(root, "--max=0").status, 0);
  });

  it("does not police the vendored primitives", () => {
    const root = writeTree({
      "apps/web/src/components/ui/a.tsx": source(BLOCK),
      "apps/web/src/components/ui/b.tsx": source(BLOCK),
    });

    assert.equal(run(root, "--max=0").status, 0);
  });

  it("does not police a test's repeated arrange block", () => {
    const root = writeTree({
      "apps/web/src/a.test.ts": source(BLOCK),
      "apps/web/src/b.test.ts": source(BLOCK),
    });

    assert.equal(run(root, "--max=0").status, 0);
  });

  it("does not police a spec, a mock or a fixture either", () => {
    const root = writeTree({
      "apps/web/playwright/a.spec.ts": source(BLOCK),
      "apps/web/playwright/b.spec.ts": source(BLOCK),
      "apps/web/src/mocks/a.ts": source(BLOCK),
      "apps/web/src/mocks/b.ts": source(BLOCK),
      "packages/core/src/fixtures/a.ts": source(BLOCK),
      "packages/core/src/fixtures/b.ts": source(BLOCK),
    });

    assert.equal(run(root, "--max=0").status, 0);
  });

  it("leaves a test's repetition to check-arrange-blocks, below this floor", () => {
    const guard = BLOCK.slice(0, 4);
    const spec = [
      'it("a", () => {',
      ...guard,
      "});",
      'it("b", () => {',
      ...guard,
      "});",
      'it("c", () => {',
      ...guard,
      "});",
    ];
    const root = writeTree({ "apps/web/src/a.test.ts": source(spec) });

    assert.equal(run(root, "--max=0").status, 0);
  });

  it("catches a copy repeated inside one production file", () => {
    const root = writeTree({
      "packages/core/src/a.ts": source([
        ...BLOCK,
        "export const one = 1;",
        ...BLOCK,
      ]),
    });

    const result = run(root, "--max=0");

    assert.equal(result.status, 1);
    assert.match(result.output, /packages\/core\/src\/a\.ts:1/);
    assert.match(result.output, /packages\/core\/src\/a\.ts:10/);
  });

  it("is a budget: the tree may carry what it carries, and no more", () => {
    const other = BLOCK.map((line) => line.replace("total", "count"));
    const root = writeTree({
      "apps/web/src/a.ts": source(BLOCK),
      "apps/web/src/b.ts": source(BLOCK),
      "apps/web/src/c.ts": source(other),
      "apps/web/src/d.ts": source(other),
    });

    assert.equal(run(root, "--max=2").status, 0);
    assert.equal(run(root, "--max=1").status, 1);
  });
});
