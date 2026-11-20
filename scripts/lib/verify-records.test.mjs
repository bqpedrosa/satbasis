import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  changedPathsInPatch,
  cycleMs,
  gateOf,
  historyRows,
  mean,
  median,
  minutes,
  quantile,
  stageMs,
  unitTestFile,
  verifyAttempts,
  verifySkips,
  verifyVerdict,
} from "./verify-records.mjs";

const HISTORY = [
  '{"stage":"gather-context","action":"run","ms":1000,"at":"2026-11-01T10:00:00.000Z"}',
  '{"stage":"verify","action":"run","ms":120000,"at":"2026-11-01T10:30:00.000Z"}',
  '{"stage":"verify","action":"skip","reason":"nothing to verify"}',
  '{"stage":"verify","action":"run","reason":"not timed"}',
].join("\n");

describe("historyRows", () => {
  it("parses every line and drops one the engine did not finish writing", () => {
    const rows = historyRows(`${HISTORY}\n{"stage":"ver`);

    assert.equal(rows.length, 4);
    assert.equal(rows[1].stage, "verify");
  });
});

describe("verifyAttempts", () => {
  it("counts the attempts that carry a wall clock, and not the skipped or untimed", () => {
    const attempts = verifyAttempts(historyRows(HISTORY));

    assert.deepEqual(
      attempts.map((row) => row.ms),
      [120000],
    );
    assert.equal(verifySkips(historyRows(HISTORY)).length, 1);
  });
});

describe("stageMs", () => {
  it("adds every stage the engine timed, so what a run spent executing is one number", () => {
    assert.equal(stageMs(historyRows(HISTORY)), 121000);
  });
});

describe("cycleMs", () => {
  it("is the wall clock between dispatch and the last update", () => {
    assert.equal(
      cycleMs({
        createdAt: "2026-11-01T10:00:00.000Z",
        updatedAt: "2026-11-01T11:30:00.000Z",
      }),
      5_400_000,
    );
  });

  it("is null for a run that did not end after it started", () => {
    assert.equal(
      cycleMs({
        createdAt: "2026-11-01T10:00:00.000Z",
        updatedAt: "2026-11-01T10:00:00.000Z",
      }),
      null,
    );
    assert.equal(cycleMs({ createdAt: "yesterday" }), null);
  });
});

describe("quantile", () => {
  it("interpolates between neighbours, so an even sample has a midpoint", () => {
    assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
    assert.equal(median([4, 1, 3, 2]), 2.5);
  });

  it("is null rather than zero for an empty sample, which is not a measurement", () => {
    assert.equal(median([]), null);
    assert.equal(mean([]), null);
  });
});

describe("minutes", () => {
  it("reads a wall clock as minutes to one decimal", () => {
    assert.equal(minutes(126_712), 2.1);
    assert.equal(minutes(null), null);
  });
});

describe("verifyVerdict", () => {
  it("reads the two lines the engine parses and nothing around them", () => {
    const verdict = verifyVerdict(
      [
        "some suite chatter",
        "PASS lint",
        "PASS typecheck",
        "FAIL apps/web/playwright/activity.spec.ts::deletes an entry",
        "FAIL src/wallet/address.test.ts > address > validates the prefix",
      ].join("\n"),
    );

    assert.deepEqual(verdict.passes, ["lint", "typecheck"]);
    assert.equal(verdict.failures.length, 2);
  });
});

describe("gateOf", () => {
  it("names the gate a signature belongs to, from the signature's own shape", () => {
    assert.equal(
      gateOf("apps/web/playwright/activity.spec.ts::deletes an entry"),
      "scenario",
    );
    assert.equal(
      gateOf("coverage-changed:apps/web/src/a.ts:12"),
      "coverage-changed",
    );
    assert.equal(gateOf("integration"), "integration");
    assert.equal(gateOf("lint"), "lint");
    assert.equal(gateOf("src/wallet/address.test.ts > address"), "unit");
  });
});

describe("unitTestFile", () => {
  it("is the file vitest printed before the case, and null for a signature with none", () => {
    assert.equal(
      unitTestFile("src/wallet/address.test.ts > address > validates"),
      "src/wallet/address.test.ts",
    );
    assert.equal(unitTestFile("unit"), null);
  });
});

describe("changedPathsInPatch", () => {
  const PATCH = [
    "diff --git a/apps/web/src/a.ts b/apps/web/src/a.ts",
    "index 111..222 100644",
    "--- a/apps/web/src/a.ts",
    "+++ b/apps/web/src/a.ts",
    "@@ -1 +1 @@",
    "-old",
    "+new",
    "diff --git a/apps/web/src/gone.ts b/apps/web/src/gone.ts",
    "deleted file mode 100644",
    "index 333..000",
    "diff --git a/docs/a.md b/docs/a.md",
    "new file mode 100644",
  ].join("\n");

  it("reads the new side of every block and leaves a deleted block out", () => {
    assert.deepEqual(changedPathsInPatch(PATCH), [
      "apps/web/src/a.ts",
      "docs/a.md",
    ]);
  });
});
