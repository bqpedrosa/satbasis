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

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-boundaries.mjs",
);

const roots = [];

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

const writeTree = (files) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "check-boundaries-")));
  roots.push(root);

  for (const [name, source] of Object.entries(files)) {
    mkdirSync(join(root, dirname(name)), { recursive: true });
    writeFileSync(join(root, name), source);
  }

  return root;
};

// The script takes the web tree from argv and the core tree from cwd, so a
// fixture root holding both exercises both walks.
const run = (root) => {
  try {
    const stdout = execFileSync(
      process.execPath,
      [SCRIPT, join(root, "apps", "web", "src")],
      { cwd: root, stdio: "pipe", encoding: "utf8" },
    );

    return { status: 0, output: stdout };
  } catch (error) {
    return {
      status: error.status,
      output: `${error.stdout ?? ""}${error.stderr ?? ""}`,
    };
  }
};

describe("check-boundaries", () => {
  it("refuses a production file that re-exports a test helper, as #443 did", () => {
    const root = writeTree({
      "apps/web/src/fixtures/index.ts":
        'export { parse } from "../test/strike-csv";\n',
      "apps/web/src/test/strike-csv.ts": "export const parse = () => null;\n",
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /§8\.4 apps\/web\/src\/fixtures\/index\.ts/);
    assert.match(result.output, /\.\.\/test\/strike-csv/);
    assert.match(result.output, /1 violation\(s\)/);
  });

  it("leaves a test file importing a test helper alone", () => {
    const root = writeTree({
      "apps/web/src/lib/health.test.ts":
        'import { ledger } from "../test/ledger-events";\n',
      "apps/web/src/test/ledger-events.ts": "export const ledger = 1;\n",
    });

    assert.equal(run(root).status, 0);
  });

  it("leaves a helper under test/ importing its sibling alone", () => {
    const root = writeTree({
      "apps/web/src/test/query-wrapper.ts":
        'import { clock } from "./clock";\n',
      "apps/web/src/test/clock.ts": "export const clock = 1;\n",
    });

    assert.equal(run(root).status, 0);
  });

  it("leaves a fixture import alone", () => {
    const root = writeTree({
      "apps/web/src/lib/thing.ts":
        'import { parse } from "../fixtures/strike-csv";\n',
      "apps/web/src/fixtures/strike-csv.ts":
        "export const parse = () => null;\n",
    });

    assert.equal(run(root).status, 0);
  });

  it("recognises the alias form of the same reach", () => {
    const root = writeTree({
      "apps/web/src/components/thing.tsx":
        'import { wrap } from "@/test/query-wrapper";\n',
      "apps/web/src/test/query-wrapper.ts": "export const wrap = () => null;\n",
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /§8\.4 apps\/web\/src\/components\/thing\.tsx/);
    assert.match(result.output, /@\/test\/query-wrapper/);
  });

  it("holds the rule in packages/core too, and spares its tests", () => {
    const root = writeTree({
      "apps/web/src/keep.ts": "export const keep = 1;\n",
      "packages/core/src/store.ts":
        'export { ledger } from "./test/ledger-events";\n',
      "packages/core/src/store.test.ts":
        'import { ledger } from "./test/ledger-events";\n',
      "packages/core/src/test/ledger-events.ts": "export const ledger = 1;\n",
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /§8\.4 packages\/core\/src\/store\.ts/);
    assert.doesNotMatch(result.output, /store\.test\.ts/);
  });
});
