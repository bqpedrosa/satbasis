import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-test-helpers.mjs",
);
const roots = [];

const INHERITED_GIT_VARIABLES = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_OBJECT_DIRECTORY",
  "GIT_COMMON_DIR",
];

for (const name of INHERITED_GIT_VARIABLES) delete process.env[name];

const alone = () => {
  const environment = { ...process.env };
  for (const name of INHERITED_GIT_VARIABLES) delete environment[name];
  return environment;
};

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

const repository = () => {
  const root = mkdtempSync(join(tmpdir(), "check-test-helpers-"));
  roots.push(root);

  const git = (args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
      env: alone(),
    }).trim();

  git(["init", "-q", "-b", "main"]);
  git(["config", "user.email", "test@example.com"]);
  git(["config", "user.name", "test"]);

  const write = (name, source) => {
    mkdirSync(join(root, dirname(name)), { recursive: true });
    writeFileSync(join(root, name), source);
  };

  const commit = (message) => {
    git(["add", "-A"]);
    git(["commit", "-qm", message]);
    return git(["rev-parse", "HEAD"]);
  };

  return { root, write, commit };
};

const run = (root, ...flags) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...flags], {
      cwd: root,
      stdio: "pipe",
      encoding: "utf8",
      env: alone(),
    });

    return { status: 0, output: stdout };
  } catch (error) {
    return {
      status: error.status,
      output: `${error.stdout ?? ""}${error.stderr ?? ""}`,
    };
  }
};

const source = (lines) => `${lines.join("\n")}\n`;

const SETUP = source([
  "const setup = (overrides: Partial<Env> = {}) => {",
  "  return createApp(overrides);",
  "};",
]);

const STUB = source([
  "const stubUpstreams = () => {",
  '  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({})));',
  "  return vi.mocked(fetch);",
  "};",
]);

const SPEC = (helper, label) =>
  `${helper}\ndescribe("${label}", () => {\n  it("works", () => {});\n});\n`;

const seeded = () => {
  const tree = repository();
  tree.write("apps/api/src/first.test.ts", SPEC(SETUP, "first"));
  tree.write("apps/api/src/second.test.ts", SPEC(SETUP, "second"));
  const base = tree.commit("base");
  return { tree, base };
};

describe("check-test-helpers", () => {
  it("refuses a duplicate helper declaration added to a second test file", () => {
    const tree = repository();
    tree.write("apps/api/src/first.test.ts", SPEC(SETUP, "first"));
    const base = tree.commit("base");
    tree.write("apps/api/src/second.test.ts", SPEC(SETUP, "second"));

    const result = run(tree.root, "--base", base);

    assert.equal(result.status, 1);
    assert.match(result.output, /apps\/api\/src\/first\.test\.ts:\d+/);
    assert.match(result.output, /apps\/api\/src\/second\.test\.ts:\d+/);
    assert.match(result.output, /setup/);
  });

  it("ignores duplicate declarations in untouched files", () => {
    const { tree, base } = seeded();

    const unchanged = run(tree.root, "--base", base);
    assert.equal(unchanged.status, 0);
    assert.match(unchanged.output, /no duplicate across test files/);

    tree.write(
      "apps/api/src/first.test.ts",
      `${SPEC(SETUP, "first")}const UNTOUCHED = true;\n`,
    );
    const outside = run(tree.root, "--base", base);
    assert.equal(outside.status, 0);
  });

  it("refuses a touched declaration duplicated in an untouched file", () => {
    const { tree, base } = seeded();
    tree.write(
      "apps/api/src/first.test.ts",
      SPEC(
        source([
          "const setup = (overrides: Partial<Env> = {}) => {",
          "    return createApp(overrides);",
          "};",
        ]),
        "first",
      ),
    );

    const result = run(tree.root, "--base", base);

    assert.equal(result.status, 1);
    assert.match(result.output, /apps\/api\/src\/first\.test\.ts:\d+/);
    assert.match(result.output, /apps\/api\/src\/second\.test\.ts:\d+/);
    assert.match(result.output, /setup/);
  });

  it("accepts a helper imported from src/test", () => {
    const { tree, base } = seeded();
    tree.write(
      "apps/api/src/test/harness.ts",
      source([
        "export const setup = (overrides: Partial<Env> = {}) => {",
        "  return createApp(overrides);",
        "};",
      ]),
    );
    tree.write(
      "apps/api/src/first.test.ts",
      `import { setup } from "./test/harness";\n${SPEC("", "first")}`,
    );
    tree.write(
      "apps/api/src/second.test.ts",
      `import { setup } from "./test/harness";\n${SPEC("", "second")}`,
    );

    const sharedFromTest = run(tree.root, "--base", base);
    assert.equal(sharedFromTest.status, 0);

    const helpersTree = repository();
    helpersTree.write("apps/api/src/first.test.ts", SPEC(STUB, "first"));
    helpersTree.write("apps/api/src/second.test.ts", SPEC(STUB, "second"));
    const helpersBase = helpersTree.commit("base");
    helpersTree.write(
      "apps/api/src/upstream-helpers.ts",
      source([
        "export const stubUpstreams = () => {",
        '  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({})));',
        "  return vi.mocked(fetch);",
        "};",
      ]),
    );
    helpersTree.write(
      "apps/api/src/first.test.ts",
      `import { stubUpstreams } from "./upstream-helpers";\n${SPEC("", "first")}`,
    );
    helpersTree.write(
      "apps/api/src/second.test.ts",
      `import { stubUpstreams } from "./upstream-helpers";\n${SPEC("", "second")}`,
    );

    const sharedFromHelpers = run(helpersTree.root, "--base", helpersBase);
    assert.equal(sharedFromHelpers.status, 0);
  });

  it("does not pair declarations whose bodies differ", () => {
    const tree = repository();
    tree.write(
      "apps/api/src/chain.test.ts",
      SPEC(
        source([
          "const setup = (overrides: Partial<Env> = {}) => {",
          "  return createApp(overrides);",
          "};",
        ]),
        "chain",
      ),
    );
    const base = tree.commit("base");
    tree.write(
      "apps/api/src/other.test.ts",
      SPEC(
        source([
          "const setup = (overrides: Partial<Env> = {}) => {",
          "  const captured = createCapturedLogger();",
          "  return createApp({ ...overrides, appLogger: captured.logger });",
          "};",
        ]),
        "other",
      ),
    );

    const result = run(tree.root, "--base", base);

    assert.equal(result.status, 0);
    assert.match(result.output, /no duplicate across test files/);

    const shapes = repository();
    shapes.write(
      "apps/api/src/chain.test.ts",
      SPEC(
        source([
          "const setup = (overrides: Partial<Env> = {}) => {",
          "  return createApp(overrides);",
          "};",
        ]),
        "chain",
      ),
    );
    const shapesBase = shapes.commit("base");
    shapes.write(
      "apps/api/src/other.test.ts",
      SPEC(
        source([
          "function setup(overrides: Partial<Env> = {}) {",
          "  return createApp(overrides);",
          "}",
        ]),
        "other",
      ),
    );

    const differentShape = run(shapes.root, "--base", shapesBase);

    assert.equal(differentShape.status, 0);
    assert.match(differentShape.output, /no duplicate across test files/);
  });

  it("scans only test files outside the excluded path classes", () => {
    const tree = repository();
    tree.write("README.md", "fixture\n");
    const base = tree.commit("base");
    const excluded = [
      "apps/web/src/mocks/a.test.ts",
      "apps/api/src/fixtures/b.test.ts",
      "apps/web/src/components/ui/c.test.tsx",
      "apps/web/src/test/d.test.ts",
      "scripts/check-something.test.mjs",
      "apps/api/src/upstream-helpers.ts",
    ];

    for (const path of excluded) {
      tree.write(path, SPEC(SETUP, path));
    }

    const skipped = run(tree.root, "--base", base);
    assert.equal(skipped.status, 0);
    assert.match(skipped.output, /checked 0 file\(s\)/);

    const included = repository();
    included.write("README.md", "fixture\n");
    const includedBase = included.commit("base");
    included.write("apps/api/src/included.test.ts", SPEC(SETUP, "api"));
    included.write("packages/core/src/included.spec.ts", SPEC(SETUP, "core"));

    const scanned = run(included.root, "--base", includedBase);
    assert.equal(scanned.status, 1);
    assert.match(scanned.output, /apps\/api\/src\/included\.test\.ts:\d+/);
    assert.match(scanned.output, /packages\/core\/src\/included\.spec\.ts:\d+/);
  });

  it("reads touched test files and lines from the diff against the base", () => {
    const uncommitted = repository();
    uncommitted.write("apps/api/src/first.test.ts", SPEC(SETUP, "first"));
    uncommitted.write("apps/api/src/second.test.ts", 'const MARKER = "x";\n');
    const base = uncommitted.commit("base");
    uncommitted.write(
      "apps/api/src/second.test.ts",
      `const MARKER = "x";\n${SETUP}`,
    );

    const edited = run(uncommitted.root, "--base", base);
    assert.equal(edited.status, 1);
    assert.match(edited.output, /apps\/api\/src\/first\.test\.ts:\d+/);
    assert.match(edited.output, /apps\/api\/src\/second\.test\.ts:\d+/);

    const untracked = repository();
    untracked.write("apps/api/src/first.test.ts", SPEC(SETUP, "first"));
    const untrackedBase = untracked.commit("base");
    untracked.write(
      "apps/api/src/untracked.test.ts",
      `const MARKER = "x";\nconst OTHER = "y";\n${SPEC(SETUP, "new")}`,
    );

    const added = run(untracked.root, "--base", untrackedBase);
    assert.equal(added.status, 1);
    assert.match(added.output, /apps\/api\/src\/first\.test\.ts:\d+/);
    assert.match(added.output, /apps\/api\/src\/untracked\.test\.ts:\d+/);
    assert.match(added.output, /setup/);

    const committed = repository();
    committed.write("apps/api/src/first.test.ts", SPEC(SETUP, "first"));
    const committedBase = committed.commit("base");
    committed.write("apps/api/src/second.test.ts", SPEC(SETUP, "second"));
    const afterSecond = committed.commit("second");
    assert.equal(run(committed.root, "--base", committedBase).status, 1);
    assert.equal(run(committed.root, "--base", afterSecond).status, 0);
  });

  it("fails closed when the base ref is missing", () => {
    const { tree } = seeded();

    const missingMergeBase = run(tree.root);
    assert.equal(missingMergeBase.status, 1);
    assert.match(missingMergeBase.output, /base-ref failure/);
    assert.match(missingMergeBase.output, /merge base/);

    const missingExplicit = run(tree.root, "--base", "does-not-exist");
    assert.equal(missingExplicit.status, 1);
    assert.match(missingExplicit.output, /base-ref failure/);
    assert.match(missingExplicit.output, /does-not-exist/);
  });

  it("normalizes whitespace and compares declarations of at least two lines", () => {
    const tree = repository();
    tree.write(
      "apps/api/src/first.test.ts",
      SPEC(
        source([
          "const arrange = (page: Page) => {",
          '  await page.click("sources-add");',
          "};",
        ]),
        "first",
      ),
    );
    const base = tree.commit("base");
    tree.write(
      "apps/api/src/second.test.ts",
      SPEC(
        source([
          "const arrange = (page: Page) => {",
          '      await   page.click("sources-add");',
          "};",
        ]),
        "second",
      ),
    );

    const normalized = run(tree.root, "--base", base);
    assert.equal(normalized.status, 1);
    assert.match(normalized.output, /arrange/);

    const singleLine = repository();
    singleLine.write(
      "apps/api/src/first.test.ts",
      'const PEER = "203.0.113.9";\n',
    );
    const singleBase = singleLine.commit("base");
    singleLine.write(
      "apps/api/src/second.test.ts",
      'const PEER = "203.0.113.9";\n',
    );

    const ignored = run(singleLine.root, "--base", singleBase);
    assert.equal(ignored.status, 0);
    assert.match(ignored.output, /no duplicate across test files/);
  });
});
