import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { isDocsOnlyChange } from "./docs-only-change.mjs";

const SCRIPT = fileURLToPath(
  new URL("./docs-only-change.mjs", import.meta.url),
);

const runCli = (args, input) =>
  spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: "utf8",
    input,
  });

describe("isDocsOnlyChange", () => {
  it("is true when every changed path is markdown", () => {
    assert.equal(
      isDocsOnlyChange(["docs/agents/adr/0029-example.md", "README.md"]),
      true,
    );
    assert.equal(isDocsOnlyChange(["docs/guide.md"]), true);
  });

  it("is false when any changed path is source", () => {
    assert.equal(
      isDocsOnlyChange(["docs/guide.md", "apps/web/src/app/page.tsx"]),
      false,
    );
    assert.equal(isDocsOnlyChange(["packages/core/src/index.ts"]), false);
  });

  it("is false when any changed path is a JSON catalogue", () => {
    assert.equal(isDocsOnlyChange(["apps/web/messages/en.json"]), false);
    assert.equal(
      isDocsOnlyChange(["README.md", "apps/web/messages/en.json"]),
      false,
    );
  });

  it("is false when any changed path is a lockfile", () => {
    assert.equal(isDocsOnlyChange(["pnpm-lock.yaml"]), false);
    assert.equal(isDocsOnlyChange(["docs/guide.md", "pnpm-lock.yaml"]), false);
  });

  it("is false when any changed path is a workflow", () => {
    assert.equal(isDocsOnlyChange([".github/workflows/ci.yml"]), false);
  });

  it("is false when any changed path is a script", () => {
    assert.equal(isDocsOnlyChange(["scripts/factory-verify.sh"]), false);
    assert.equal(
      isDocsOnlyChange(["docs/guide.md", "scripts/docs-only-change.mjs"]),
      false,
    );
  });

  it("is false for an empty list", () => {
    assert.equal(isDocsOnlyChange([]), false);
    assert.equal(isDocsOnlyChange(["", "  "]), false);
  });

  it("is false when the changed set is undeterminable", () => {
    assert.equal(isDocsOnlyChange(null), false);
    assert.equal(isDocsOnlyChange(undefined), false);
  });
});

describe("docs-only-change CLI", () => {
  it("exits 0 for markdown paths given as arguments", () => {
    const result = runCli(["docs/guide.md", "README.md"], "");

    assert.equal(result.status, 0);
    assert.equal(result.stdout, "");
  });

  it("exits 0 for a markdown-only listing on stdin", () => {
    const result = runCli([], "docs/guide.md\nREADME.md\n");

    assert.equal(result.status, 0);
  });

  it("exits 1 when the listing holds a non-markdown path", () => {
    const result = runCli([], "docs/guide.md\napps/web/src/index.ts\n");

    assert.equal(result.status, 1);
  });

  it("exits 1 for an empty listing", () => {
    const result = runCli([], "");

    assert.equal(result.status, 1);
  });
});
