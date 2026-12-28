import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  dependencyRecords,
  importSpecifiers,
  isTestFile,
  kindOf,
  selectTests,
  WHOLE_SUITE,
} from "./test-selection.mjs";

const PACKAGES = [
  {
    dir: "apps/web",
    name: "@satbasis/web",
    entries: { ".": "apps/web/src/index.ts" },
  },
  {
    dir: "packages/core",
    name: "@satbasis/core",
    entries: {
      ".": "packages/core/src/index.ts",
      "./fixtures": "packages/core/src/fixtures/index.ts",
    },
  },
];

const ALIASES = [{ prefix: "@/", dir: "apps/web/src" }];

const sources = (files) => Object.fromEntries(Object.entries(files));

const graph = (files, testFiles, packages = PACKAGES) =>
  dependencyRecords({
    sources: sources(files),
    files: new Set(Object.keys(files)),
    testFiles,
    packages,
    aliases: ALIASES,
  });

describe("importSpecifiers", () => {
  it("reads a clause that spans lines, a side effect, and a literal dynamic import", () => {
    const { specifiers, dynamic } = importSpecifiers(
      [
        "import {",
        "  formatSats,",
        '} from "./formatters";',
        'import "server-only";',
        'const lazy = await import("./lazy");',
        'const loader = require("./legacy");',
      ].join("\n"),
    );

    assert.deepEqual(specifiers, [
      "./formatters",
      "server-only",
      "./lazy",
      "./legacy",
    ]);
    assert.equal(dynamic, false);
  });

  it("flags a computed import, which is the dependency a record cannot hold", () => {
    const { dynamic } = importSpecifiers(
      'const messages = await import("../messages/" + locale + ".json");',
    );

    assert.equal(dynamic, true);
  });
});

describe("kindOf", () => {
  it("separates a source a test may import from what a change to it reaches", () => {
    assert.equal(kindOf(PACKAGES, "apps/web/src/lib/formatters.ts"), "source");
    assert.equal(kindOf(PACKAGES, "apps/web/src/lib/index.ts"), "shared");
    assert.equal(kindOf(PACKAGES, "apps/web/vitest.setup.ts"), "shared");
    assert.equal(kindOf(PACKAGES, "apps/web/src/test/render.tsx"), "shared");
    assert.equal(kindOf(PACKAGES, "apps/web/package.json"), "root");
    assert.equal(kindOf(PACKAGES, "scripts/measure-cycle.mjs"), "root");
    assert.equal(
      kindOf(PACKAGES, "docs/agents/adr/0019-x.md"),
      "documentation",
    );
    assert.equal(
      kindOf(PACKAGES, "apps/web/src/lib/README.md"),
      "documentation",
    );
  });
});

describe("dependencyRecords", () => {
  it("gives a test the files it reaches through a module, and through a barrel's re-export", () => {
    const records = graph(
      {
        "apps/web/src/lib/formatters.ts": "export const formatSats = 1;",
        "apps/web/src/lib/index.ts": 'export * from "./formatters";',
        "apps/web/src/lib/formatters.test.ts":
          'import { formatSats } from "./index";',
        "apps/web/src/lib/orphan.ts": "export const orphan = 1;",
        "apps/web/src/lib/orphan.test.ts": 'import { orphan } from "./orphan";',
      },
      [
        "apps/web/src/lib/formatters.test.ts",
        "apps/web/src/lib/orphan.test.ts",
      ],
    );

    assert.deepEqual(
      records.get("apps/web/src/lib/formatters.test.ts").sort(),
      ["apps/web/src/lib/formatters.ts", "apps/web/src/lib/index.ts"],
    );
    assert.deepEqual(records.get("apps/web/src/lib/orphan.test.ts"), [
      "apps/web/src/lib/orphan.ts",
    ]);
  });

  it("resolves a workspace package through its export map, subpath included", () => {
    const records = graph(
      {
        "packages/core/src/index.ts": 'export * from "./ledger";',
        "packages/core/src/ledger.ts": "export const ledger = 1;",
        "packages/core/src/fixtures/index.ts": "export const fixture = 1;",
        "packages/core/src/fixtures/run.ts": "export const run = 1;",
        "apps/web/src/lib/a.test.ts":
          'import { ledger } from "@satbasis/core";',
        "apps/web/src/lib/b.test.ts":
          'import { fixture } from "@satbasis/core/fixtures";',
      },
      ["apps/web/src/lib/a.test.ts", "apps/web/src/lib/b.test.ts"],
    );

    assert.ok(
      records
        .get("apps/web/src/lib/a.test.ts")
        .includes("packages/core/src/ledger.ts"),
    );
    assert.ok(
      records
        .get("apps/web/src/lib/b.test.ts")
        .includes("packages/core/src/fixtures/index.ts"),
    );
    assert.equal(
      records
        .get("apps/web/src/lib/b.test.ts")
        .includes("packages/core/src/ledger.ts"),
      false,
    );
  });

  it("is no record at all for an export the package does not declare", () => {
    const records = graph(
      {
        "packages/core/src/index.ts": "export const ledger = 1;",
        "apps/web/src/lib/a.test.ts":
          'import { x } from "@satbasis/core/internal";',
      },
      ["apps/web/src/lib/a.test.ts"],
    );

    assert.equal(records.get("apps/web/src/lib/a.test.ts"), null);
  });

  it("is no record for a test that reaches a computed import", () => {
    const records = graph(
      {
        "apps/web/src/lib/loader.ts":
          'export const load = (name) => import("./" + name + ".ts");',
        "apps/web/src/lib/a.test.ts": 'import { load } from "./loader";',
        "apps/web/src/lib/b.test.ts": 'import { other } from "./other";',
        "apps/web/src/lib/other.ts": "export const other = 1;",
      },
      ["apps/web/src/lib/a.test.ts", "apps/web/src/lib/b.test.ts"],
    );

    assert.equal(records.get("apps/web/src/lib/a.test.ts"), null);
    assert.deepEqual(records.get("apps/web/src/lib/b.test.ts"), [
      "apps/web/src/lib/other.ts",
    ]);
  });
});

describe("selectTests", () => {
  const records = new Map([
    ["apps/web/src/lib/a.test.ts", ["apps/web/src/lib/a.ts"]],
    ["apps/web/src/lib/b.test.ts", ["apps/web/src/lib/b.ts"]],
  ]);
  const selection = (changed, overrides = {}) =>
    selectTests({
      packages: PACKAGES,
      changed,
      records,
      modules: [
        "apps/web/src/lib/a.ts",
        "apps/web/src/lib/b.ts",
        "apps/web/src/lib/a.test.ts",
        "apps/web/src/lib/b.test.ts",
      ],
      ...overrides,
    });

  it("selects the test that reaches a changed source and leaves the rest alone", () => {
    const chosen = selection(["apps/web/src/lib/b.ts"]);

    assert.equal(chosen.scope, "selected");
    assert.deepEqual(chosen.tests, ["apps/web/src/lib/b.test.ts"]);
  });

  it("runs a changed test itself", () => {
    const chosen = selection(["apps/web/src/lib/a.test.ts"]);

    assert.deepEqual(chosen.tests, ["apps/web/src/lib/a.test.ts"]);
  });

  it("selects nothing for a documentation change, which no test reads", () => {
    const chosen = selection(["docs/agents/adr/0019-x.md", "README.md"]);

    assert.equal(chosen.scope, "selected");
    assert.deepEqual(chosen.tests, []);
  });

  it("widens on a shared path, a package root and a source the scan never saw", () => {
    for (const path of [
      "apps/web/src/lib/index.ts",
      "apps/web/package.json",
      "apps/web/src/lib/unknown.ts",
    ]) {
      const chosen = selection([path]);

      assert.equal(chosen.scope, WHOLE_SUITE, path);
      assert.equal(chosen.tests.length, records.size, path);
      assert.equal(chosen.reasons.length, 1, path);
    }
  });

  it("widens when any record is null, because a missing record runs more and never less", () => {
    const chosen = selection(["apps/web/src/lib/a.ts"], {
      records: new Map([
        ["apps/web/src/lib/a.test.ts", ["apps/web/src/lib/a.ts"]],
        ["apps/web/src/lib/unknown.test.ts", null],
      ]),
    });

    assert.equal(chosen.scope, WHOLE_SUITE);
    assert.deepEqual(
      chosen.reasons.map(({ path }) => path),
      ["apps/web/src/lib/unknown.test.ts"],
    );
  });
});

describe("isTestFile", () => {
  it("recognises the suite's own file names and not a module beside them", () => {
    assert.equal(isTestFile("apps/web/src/lib/a.test.ts"), true);
    assert.equal(isTestFile("apps/web/src/lib/a.test.tsx"), true);
    assert.equal(isTestFile("apps/web/src/lib/a.ts"), false);
  });
});
