import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-navigations.mjs",
);

const roots = [];

const writeCases = (cases) => {
  const root = mkdtempSync(join(tmpdir(), "check-navigations-"));
  const playwright = join(root, "apps", "web", "playwright");

  roots.push(root);
  mkdirSync(playwright, { recursive: true });
  for (const [name, source] of Object.entries(cases)) {
    writeFileSync(join(playwright, name), source);
  }

  return root;
};

const run = (root) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT], {
      cwd: root,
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

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("check-navigations", () => {
  it("accepts a raw navigation in the settle helper and in csp.spec.ts", () => {
    const root = writeCases({
      "settle.ts": "const response = await page.goto(url);\n",
      "csp.spec.ts": "await page.goto(loopbackUrl);\n",
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(result.output, /checked 2 file\(s\)/);
  });

  it("rejects a raw navigation in a spec file", () => {
    const root = writeCases({
      "activity.spec.ts":
        'test("x", async ({ page }) => {\n  await page.goto("/");\n});\n',
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /navigations: apps\/web\/playwright\/activity\.spec\.ts:2 issues page\.goto; use the settle helper \(§8\.4\)/,
    );
  });

  it("rejects a raw reload in a playwright helper", () => {
    const root = writeCases({
      "ledger-helpers.ts":
        "export const again = async (page) => {\n  await page.reload();\n};\n",
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /ledger-helpers\.ts:2 issues page\.reload/);
  });

  it("rejects a navigation whose response is read", () => {
    const root = writeCases({
      "smoke.spec.ts": 'const response = await page.goto("/");\n',
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /smoke\.spec\.ts:1 issues page\.goto/);
  });

  it("accepts a navigation named only in a line comment or a block comment", () => {
    const root = writeCases({
      "notes.spec.ts":
        '// await page.goto("/") is what the helper wraps\nconst note = "x";\n/* await page.reload() */\n',
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(result.output, /checked 1 file\(s\)/);
  });

  it("reads a call whose URL carries a double slash", () => {
    const root = writeCases({
      "smoke.spec.ts": 'await page.goto("http://localhost:3000/");\n',
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /smoke\.spec\.ts:1 issues page\.goto/);
  });

  it("rejects a third file, so the allowlist cannot grow silently", () => {
    const root = writeCases({
      "settle.ts": "",
      "csp.spec.ts": "",
      "settled.spec.ts": 'await page.goto("/");\n',
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /settled\.spec\.ts:1 issues page\.goto/);
    assert.match(result.output, /1 violation\(s\)/);
  });
});
