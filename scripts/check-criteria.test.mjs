import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "check-criteria.mjs");
const VERIFY = join(HERE, "factory-verify.sh");
const SCRIPT_SOURCE = readFileSync(SCRIPT, "utf8");

const roots = [];

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

const writeTree = (files) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "check-criteria-")));
  roots.push(root);

  for (const [name, source] of Object.entries(files)) {
    mkdirSync(join(root, dirname(name)), { recursive: true });
    writeFileSync(join(root, name), source);
  }

  return root;
};

const criteria = (rows) =>
  `${[
    "| # | Criterion | Traces to | Verified by |",
    "| --- | --- | --- | --- |",
    ...rows.map(([id, text, kind]) => `| ${id} | ${text} | spec | ${kind} |`),
  ].join("\n")}\n`;

const writeCriteria = (root, id, rows) => {
  const path = join(root, ".factory/runs", id, "criteria.md");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, criteria(rows));
};

const invoke = (root, args = []) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...args], {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
      env: process.env,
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

const runCheck = (root, id = "7") => invoke(root, [id]);

const runVerify = (root, args = []) => {
  const bin = join(root, ".bin");
  const environment = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH ?? ""}`,
  };

  try {
    const stdout = execFileSync("bash", [VERIFY, ...args], {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
      env: environment,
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

const verifyFixture = (criteriaRows) => {
  const root = writeTree({
    "scripts/check-criteria.mjs": SCRIPT_SOURCE,
    "scripts/coverage-changed.mjs": "process.exit(0);\n",
    ".bin/pnpm": "#!/usr/bin/env bash\nexit 0\n",
    ".bin/docker": "#!/usr/bin/env bash\nexit 0\n",
    "packages/core/src/thing.test.ts": 'it("does the thing", () => {});\n',
  });
  chmodSync(join(root, ".bin/pnpm"), 0o755);
  chmodSync(join(root, ".bin/docker"), 0o755);
  if (criteriaRows !== undefined) {
    writeCriteria(root, "42", criteriaRows);
  }
  return root;
};

describe("check-criteria", () => {
  it("rejects a criterion without a test file and test title", () => {
    const root = writeTree({});
    writeCriteria(root, "7", [
      ["C1", "The warning is shown on the Home screen.", "unit"],
    ]);

    const result = runCheck(root);

    assert.equal(result.code, 1);
    assert.match(result.stdout, /^FAIL criteria:C1$/m);
    assert.match(result.stdout, /^cause: .*test file/m);
    assert.match(result.stdout, /^cause: .*quoted test title/m);
  });

  it("accepts a criterion naming an existing test file and title", () => {
    const root = writeTree({
      "packages/core/src/thing.test.ts": 'it("does the thing", () => {});\n',
    });
    writeCriteria(root, "7", [
      [
        "C1",
        '`packages/core/src/thing.test.ts`\'s "does the thing" proves it.',
        "unit",
      ],
    ]);

    const result = runCheck(root);

    assert.equal(result.code, 0);
    assert.equal(result.stdout, "PASS criteria\n");
  });

  it("rejects a criterion naming a missing test file or title", () => {
    const root = writeTree({
      "packages/core/src/thing.test.ts": 'it("does the thing", () => {});\n',
    });
    writeCriteria(root, "7", [
      [
        "C1",
        '`packages/core/src/missing.test.ts`\'s "does the thing" proves it.',
        "unit",
      ],
      [
        "C2",
        '`packages/core/src/thing.test.ts`\'s "does something else" proves it.',
        "unit",
      ],
    ]);

    const result = runCheck(root);

    assert.equal(result.code, 1);
    assert.match(result.stdout, /^FAIL criteria:C1$/m);
    assert.match(result.stdout, /^FAIL criteria:C2$/m);
    assert.match(result.stdout, /^cause: test file does not exist:/m);
    assert.match(result.stdout, /^cause: quoted title is not declared in/m);
  });

  it("accepts a quoted title through an interpolation slot", () => {
    const root = writeTree({
      "apps/web/src/lib/warnings.test.ts": [
        'it.each(WARNING_CASES)("links $kind to the screen that resolves it", () => {});',
        // biome-ignore lint/suspicious/noTemplateCurlyInString: the fixture writes a template title into the test file
        "it(`shows ${kind} labels`, () => {});",
        "",
      ].join("\n"),
    });
    writeCriteria(root, "7", [
      [
        "C1",
        '`apps/web/src/lib/warnings.test.ts`\'s "links statementLagUnreconciled to the screen that resolves it" proves it.',
        "unit",
      ],
      [
        "C2",
        '`apps/web/src/lib/warnings.test.ts`\'s "shows statementLagUnreconciled labels" proves it.',
        "unit",
      ],
    ]);

    const result = runCheck(root);

    assert.equal(result.code, 0);
    assert.equal(result.stdout, "PASS criteria\n");
  });

  it("accepts a review criterion naming its reading paths", () => {
    const root = writeTree({
      "apps/web/src/lib/thing.ts": "export const thing = 1;\n",
    });
    writeCriteria(root, "7", [
      ["C1", "a reading of `apps/web/src/lib/thing.ts` decides it.", "review"],
      ["C2", "a reading of the diff decides it.", "review"],
    ]);

    const result = runCheck(root);

    assert.equal(result.code, 0);
    assert.equal(result.stdout, "PASS criteria\n");
  });

  it("accepts a typecheck criterion naming its declaration", () => {
    const root = writeTree({
      "packages/core/src/contract/index.ts":
        "export const WARNING_TARGETS: Record<string, string> = {};\n",
    });
    writeCriteria(root, "7", [
      [
        "C1",
        "`WARNING_TARGETS: Record<string, string>` in `packages/core/src/contract/index.ts` is exhaustive.",
        "typecheck",
      ],
      ["C2", "`WARNING_TARGETS` is exhaustive.", "typecheck"],
    ]);

    const result = runCheck(root);

    assert.equal(result.code, 0);
    assert.equal(result.stdout, "PASS criteria\n");
  });

  it("rejects a multi-kind or unknown Verified by cell", () => {
    const root = writeTree({
      "packages/core/src/thing.ts": "export const thing = 1;\n",
      "packages/core/src/thing.test.ts": 'it("does the thing", () => {});\n',
      "apps/web/playwright/flow.spec.ts":
        'test("flows end to end", () => {});\n',
      "docs/design/field-lists/home.md": "# Home\n",
    });
    const proof = '`packages/core/src/thing.test.ts`\'s "does the thing"';
    writeCriteria(root, "7", [
      ["C1", `${proof} proves it.`, "typecheck + unit"],
      ["C2", `${proof} proves it.`, "unit:packages/core/src/thing.test.ts"],
      ["C3", `${proof} proves it.`, "scenario"],
      ["C4", `${proof} proves it.`, "review decides it"],
      ["C5", `${proof} proves it.`, ""],
    ]);

    const rejected = runCheck(root);

    assert.equal(rejected.code, 1);
    for (const id of ["C1", "C2", "C3", "C4", "C5"]) {
      assert.match(rejected.stdout, new RegExp(`^FAIL criteria:${id}$`, "m"));
    }
    assert.match(
      rejected.stdout,
      /^cause: Verified by must be exactly one of unit, typecheck, integration, review/m,
    );

    const validRoot = writeTree({
      "packages/core/src/thing.ts": "export const thing = 1;\n",
      "packages/core/src/thing.test.ts": 'it("does the thing", () => {});\n',
      "apps/web/playwright/flow.spec.ts":
        'test("flows end to end", () => {});\n',
      "docs/design/field-lists/home.md": "# Home\n",
    });
    writeCriteria(validRoot, "7", [
      ["C1", `${proof} proves it.`, "UNIT"],
      ["C2", "`packages/core/src/thing.ts` is typed.", "typecheck"],
      [
        "C3",
        '`apps/web/playwright/flow.spec.ts`\'s "flows end to end" proves it.',
        "integration",
      ],
      [
        "C4",
        "a reading of `docs/design/field-lists/home.md` decides it.",
        "Review",
      ],
    ]);

    const accepted = runCheck(validRoot);

    assert.equal(accepted.code, 0);
    assert.equal(accepted.stdout, "PASS criteria\n");
  });

  it("prints nothing for a run with no criteria file or no run id", () => {
    const root = writeTree({});

    const missing = runCheck(root, "404");
    const manual = runCheck(root, "no-run-id");
    const bare = invoke(root, []);

    assert.equal(missing.code, 0);
    assert.equal(missing.stdout, "");
    assert.equal(manual.code, 0);
    assert.equal(manual.stdout, "");
    assert.equal(bare.code, 0);
    assert.equal(bare.stdout, "");
  });

  it("verify prints a stable criteria signature for an unfinished criterion", () => {
    const root = verifyFixture([["C1", "The warning is shown.", "unit"]]);

    const first = runVerify(root, ["42"]);
    const second = runVerify(root, ["42"]);

    assert.equal(first.code, 1);
    assert.match(first.stdout, /^FAIL criteria:C1$/m);
    assert.match(first.stdout, /^cause: .*test file/m);
    const firstFailure = first.stdout
      .split("\n")
      .find((line) => line.startsWith("FAIL criteria:"));
    const secondFailure = second.stdout
      .split("\n")
      .find((line) => line.startsWith("FAIL criteria:"));
    assert.equal(firstFailure, secondFailure);
    assert.equal(firstFailure, "FAIL criteria:C1");
  });

  it("verify prints PASS criteria for a valid file and nothing without one", () => {
    const valid = verifyFixture([
      [
        "C1",
        '`packages/core/src/thing.test.ts`\'s "does the thing" proves it.',
        "unit",
      ],
    ]);
    const absent = verifyFixture();

    const passed = runVerify(valid, ["42"]);
    const manual = runVerify(absent);
    const noFile = runVerify(absent, ["42"]);

    assert.equal(passed.code, 0);
    assert.match(passed.stdout, /^PASS criteria$/m);
    assert.equal(manual.code, 0);
    assert.doesNotMatch(manual.stdout, /criteria/);
    assert.equal(noFile.code, 0);
    assert.doesNotMatch(noFile.stdout, /criteria/);
  });
});
