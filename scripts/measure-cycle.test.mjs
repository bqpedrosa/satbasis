import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./measure-cycle.mjs", import.meta.url));

const created = [];

const runsDirectory = (runs) => {
  const root = mkdtempSync(join(tmpdir(), "measure-cycle-"));
  created.push(root);

  for (const [id, files] of Object.entries(runs)) {
    for (const [name, text] of Object.entries(files)) {
      const path = join(root, id, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    }
  }

  return root;
};

const measure = (root) =>
  spawnSync(process.execPath, [SCRIPT, root], { encoding: "utf8" });

const value = (output, label) => {
  const line = output
    .split("\n")
    .find((candidate) => candidate.startsWith(`${label}\t`));

  return line === undefined ? null : line.slice(label.length + 1);
};

after(() => {
  for (const root of created) rmSync(root, { recursive: true, force: true });
});

describe("measure-cycle", () => {
  it("reads one run's attempts, its share of the cycle and the gates its verify printed", () => {
    const root = runsDirectory({
      a: {
        "status.json": JSON.stringify({
          createdAt: "2026-11-01T10:00:00.000Z",
          updatedAt: "2026-11-01T11:00:00.000Z",
        }),
        "history.ndjson": [
          '{"stage":"gather-context","action":"run","ms":60000}',
          '{"stage":"verify","action":"run","ms":120000}',
          '{"stage":"verify","action":"skip"}',
          '{"stage":"verify","action":"run"}',
        ].join("\n"),
        "evidence/verify-1.log": "PASS lint\nPASS unit\n",
      },
    });

    const { stdout } = measure(root);

    assert.equal(value(stdout, "runs"), "1");
    assert.equal(value(stdout, "verify attempts"), "1 (1 skipped)");
    assert.equal(
      value(stdout, "verify attempt ms"),
      "median 2 min, mean 2 min, p90 2 min, p25 2 min",
    );
    assert.equal(
      value(stdout, "cycle ms (createdAt → updatedAt)"),
      "n=1, median 60 min, p25 60 min, p75 60 min",
    );
    assert.equal(
      value(stdout, "verify share of the cycle"),
      "median 3.3%, p90 3.3%",
    );
    assert.equal(value(stdout, "PASS lines by gate"), "lint 1, unit 1");
    assert.equal(value(stdout, "FAIL lines by gate"), "none");
  });

  it("counts a run whose verify printed a failure against the gate that printed it", () => {
    const root = runsDirectory({
      b: {
        "status.json": JSON.stringify({
          createdAt: "2026-11-02T10:00:00.000Z",
          updatedAt: "2026-11-02T10:30:00.000Z",
        }),
        "history.ndjson": '{"stage":"verify","action":"run","ms":60000}\n',
        "evidence/verify-1.log":
          "PASS unit\nFAIL apps/web/playwright/activity.spec.ts::deletes an entry\nFAIL coverage-changed:apps/web/src/a.ts:12\n",
        "diff.patch": "diff --git a/apps/web/src/a.ts b/apps/web/src/a.ts\n",
      },
    });

    const { stdout } = measure(root);

    assert.equal(
      value(stdout, "FAIL lines by gate"),
      "scenario 1, coverage-changed 1",
    );
    assert.equal(value(stdout, "runs with a recorded diff"), "1 of 1");
  });

  it("restricts the reading to a window, so a quoted median names the runs behind it", () => {
    const root = runsDirectory({
      old: {
        "status.json": JSON.stringify({
          createdAt: "2026-10-01T10:00:00.000Z",
          updatedAt: "2026-10-01T11:00:00.000Z",
        }),
        "history.ndjson": '{"stage":"verify","action":"run","ms":60000}\n',
      },
      recent: {
        "status.json": JSON.stringify({
          createdAt: "2026-10-20T10:00:00.000Z",
          updatedAt: "2026-10-20T11:00:00.000Z",
        }),
        "history.ndjson": '{"stage":"verify","action":"run","ms":120000}\n',
      },
    });

    const all = value(measure(root).stdout, "runs");
    const since = spawnSync(
      process.execPath,
      [SCRIPT, root, "--since", "2026-10-10"],
      { encoding: "utf8" },
    );

    assert.equal(all, "2");
    assert.equal(value(since.stdout, "runs"), "1");
    assert.equal(value(since.stdout, "since"), "2026-10-10");
    assert.equal(value(since.stdout, "verify minutes across the window"), "2");
  });

  it("reports no median rather than zero when a directory holds no attempt", () => {
    const root = runsDirectory({});

    const { stdout } = measure(root);

    assert.equal(value(stdout, "verify attempts"), "0 (0 skipped)");
    assert.equal(
      value(stdout, "cycle ms (createdAt → updatedAt)"),
      "n=0, median null min, p25 null min, p75 null min",
    );
  });
});
