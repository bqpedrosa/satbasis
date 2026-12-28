import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  artifactPaths,
  FAIL_LINE,
  failureLine,
  judge,
  judgedPaths,
  PASS_LINE,
  uncoveredLines,
} from "./coverage-changed.mjs";

const PACKAGES = [
  { package: "@satbasis/core", dir: "packages/core", slug: "core" },
  { package: "@satbasis/api", dir: "apps/api", slug: "api" },
  { package: "@satbasis/web", dir: "apps/web", slug: "web" },
];

const span = (start, end = start) => ({
  start: { line: start, column: 0 },
  end: { line: end, column: 0 },
});

/** An istanbul record: `statements` and `branches` are [line(s), count(s)] pairs. */
const record = ({ statements = [], branches = [] } = {}) => ({
  statementMap: Object.fromEntries(
    statements.map(([loc], index) => [String(index), loc]),
  ),
  s: Object.fromEntries(
    statements.map(([, count], index) => [String(index), count]),
  ),
  branchMap: Object.fromEntries(
    branches.map(([loc], index) => [String(index), { loc, type: "if" }]),
  ),
  b: Object.fromEntries(
    branches.map(([, counts], index) => [String(index), counts]),
  ),
});

const SOURCE = "packages/core/src/wallet/thing.ts";

describe("judgedPaths", () => {
  it("judges the changed sources under each package's src, and nothing else", () => {
    const judged = judgedPaths(PACKAGES, [
      "packages/core/src/wallet/thing.ts",
      "apps/api/src/features/portfolio/portfolio.route.ts",
      "apps/web/src/components/order-table.tsx",
      "apps/web/src/app/(app)/_lib/use-backup-warnings.ts",
      "packages/core/src/wallet/thing.test.ts",
      "apps/web/src/components/order-table.spec.tsx",
      "packages/core/src/fixtures/wallet.ts",
      "apps/web/src/app/_components/__tests__/thing.tsx",
      "docs/design/strike-csv.md",
      "packages/core/vitest.config.ts",
      "apps/web/playwright/order.spec.ts",
    ]);

    assert.deepEqual(
      judged.map(({ dir }) => dir),
      ["packages/core", "apps/api", "apps/web"],
    );
    assert.deepEqual(judged[0].files, ["packages/core/src/wallet/thing.ts"]);
    assert.deepEqual(judged[2].files, [
      "apps/web/src/components/order-table.tsx",
      "apps/web/src/app/(app)/_lib/use-backup-warnings.ts",
    ]);
  });

  it("says nothing was judged when only tests and fixtures changed", () => {
    assert.deepEqual(
      judgedPaths(PACKAGES, [
        "packages/core/src/wallet/thing.test.ts",
        "packages/core/src/fixtures/wallet.ts",
      ]),
      [],
    );
  });
});

describe("artifactPaths", () => {
  it("makes the report's absolute keys repository-relative", () => {
    const root = join("work", "satbasis");
    const paths = artifactPaths(
      {
        [join(root, "packages", "core", "src", "wallet", "thing.ts")]: {},
      },
      root,
    );

    assert.deepEqual(Object.keys(paths), [SOURCE]);
  });

  it("drops a key another tree wrote", () => {
    const root = join("work", "satbasis");
    const paths = artifactPaths(
      {
        [join(root, "packages", "core", "src", "wallet", "thing.ts")]: {},
        [join("elsewhere", "satbasis", SOURCE)]: {},
      },
      root,
    );

    assert.deepEqual(Object.keys(paths), [SOURCE]);
  });
});

describe("uncoveredLines", () => {
  it("leaves a line whose statement executes", () => {
    const coverage = record({ statements: [[span(3), 2]] });

    assert.deepEqual(uncoveredLines([3], coverage), []);
  });

  it("names a line whose statement no test executes", () => {
    const coverage = record({ statements: [[span(3), 0]] });

    assert.deepEqual(uncoveredLines([3], coverage), [3]);
  });

  it("counts a multi-line statement as covering every line it spans", () => {
    const coverage = record({ statements: [[span(2, 4), 1]] });

    assert.deepEqual(uncoveredLines([2, 3, 4], coverage), []);
  });

  it("names a line whose statement executes but whose branch is never taken", () => {
    const coverage = record({
      statements: [[span(5), 4]],
      branches: [[span(5), [0, 0]]],
    });

    assert.deepEqual(uncoveredLines([5], coverage), [5]);
  });

  it("leaves a line whose branch was taken", () => {
    const coverage = record({
      statements: [[span(5), 4]],
      branches: [[span(5), [0, 3]]],
    });

    assert.deepEqual(uncoveredLines([5], coverage), []);
  });

  it("leaves a line carrying only a branch a test took", () => {
    const coverage = record({ branches: [[span(7), [0, 2]]] });

    assert.deepEqual(uncoveredLines([7], coverage), []);
  });

  it("says nothing about a line carrying no statement or branch", () => {
    const coverage = record({ statements: [[span(1), 1]] });

    assert.deepEqual(uncoveredLines([2], coverage), []);
  });
});

describe("judge", () => {
  const judged = [{ dir: "packages/core", files: [SOURCE] }];

  it("passes with exactly one PASS line when every judged line executes", () => {
    const verdict = judge({
      judged,
      changed: { [SOURCE]: [1] },
      artifacts: {
        "packages/core": { [SOURCE]: record({ statements: [[span(1), 1]] }) },
      },
    });

    assert.deepEqual(verdict.lines, [PASS_LINE]);
    assert.equal(verdict.passed, true);
  });

  it("names each uncovered line and drops the PASS line", () => {
    const verdict = judge({
      judged,
      changed: { [SOURCE]: [1, 2] },
      artifacts: {
        "packages/core": {
          [SOURCE]: record({
            statements: [
              [span(1), 1],
              [span(2), 0],
            ],
          }),
        },
      },
    });

    assert.deepEqual(verdict.lines, [
      "FAIL coverage-changed:packages/core/src/wallet/thing.ts:2",
    ]);
    assert.equal(verdict.lines[0], failureLine(SOURCE, 2));
    assert.equal(verdict.passed, false);
  });

  it("does not fail a judged file the artifact does not carry", () => {
    const verdict = judge({
      judged: [
        {
          dir: "packages/core",
          files: [SOURCE, "packages/core/src/wallet/other.ts"],
        },
      ],
      changed: {
        [SOURCE]: [1],
        "packages/core/src/wallet/other.ts": [3],
      },
      artifacts: {
        "packages/core": { [SOURCE]: record({ statements: [[span(1), 1]] }) },
      },
    });

    assert.deepEqual(verdict.lines, [PASS_LINE]);
    assert.equal(verdict.passed, true);
  });

  it("fails with the colon-less line when a package left no readable artifact", () => {
    const verdict = judge({
      judged,
      changed: { [SOURCE]: [1] },
      artifacts: { "packages/core": null },
    });

    assert.deepEqual(verdict.lines, [FAIL_LINE]);
    assert.equal(verdict.passed, false);
    assert.match(
      verdict.diagnostics.join("\n"),
      /no readable coverage artifact/,
    );
  });

  it("prints no line at all when nothing was judged", () => {
    const verdict = judge({ judged: [], changed: {}, artifacts: {} });

    assert.deepEqual(verdict.lines, []);
    assert.equal(verdict.passed, true);
  });

  it("keeps the FAIL lines and no PASS when one package of two fails", () => {
    const verdict = judge({
      judged: [
        { dir: "packages/core", files: [SOURCE] },
        { dir: "apps/api", files: ["apps/api/src/lib/price.ts"] },
      ],
      changed: { [SOURCE]: [1], "apps/api/src/lib/price.ts": [1] },
      artifacts: {
        "packages/core": { [SOURCE]: record({ statements: [[span(1), 1]] }) },
        "apps/api": null,
      },
    });

    assert.deepEqual(verdict.lines, [FAIL_LINE]);
    assert.equal(verdict.passed, false);
  });
});
