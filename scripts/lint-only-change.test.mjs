import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { isLintOnlyChange } from "./lint-only-change.mjs";

const SCRIPT = fileURLToPath(
  new URL("./lint-only-change.mjs", import.meta.url),
);

const runCli = (args, input) =>
  spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: "utf8",
    input,
  });

describe("isLintOnlyChange", () => {
  it("is true when every changed path is markdown", () => {
    assert.equal(
      isLintOnlyChange(["docs/agents/adr/0032-example.md", "README.md"]),
      true,
    );
    assert.equal(isLintOnlyChange(["docs/guide.md"]), true);
  });

  it("is true when the changed paths are factory.toml alone", () => {
    assert.equal(isLintOnlyChange(["factory.toml"]), true);
  });

  it("is true when the changed paths are factory.toml and markdown", () => {
    assert.equal(
      isLintOnlyChange(["factory.toml", "docs/guide.md", "README.md"]),
      true,
    );
  });

  it("is false when the changed paths include factory.toml and source", () => {
    assert.equal(
      isLintOnlyChange(["factory.toml", "apps/web/src/app/page.tsx"]),
      false,
    );
  });

  it("is false when any changed path is source", () => {
    assert.equal(
      isLintOnlyChange(["docs/guide.md", "apps/web/src/app/page.tsx"]),
      false,
    );
    assert.equal(isLintOnlyChange(["packages/core/src/index.ts"]), false);
  });

  it("is false when any changed path is a JSON catalogue", () => {
    assert.equal(isLintOnlyChange(["apps/web/messages/en.json"]), false);
    assert.equal(
      isLintOnlyChange(["README.md", "apps/web/messages/en.json"]),
      false,
    );
  });

  it("is false when any changed path is a lockfile", () => {
    assert.equal(isLintOnlyChange(["pnpm-lock.yaml"]), false);
    assert.equal(isLintOnlyChange(["docs/guide.md", "pnpm-lock.yaml"]), false);
  });

  it("is false when any changed path is a workflow", () => {
    assert.equal(isLintOnlyChange([".github/workflows/ci.yml"]), false);
  });

  it("is false when any changed path is a script", () => {
    assert.equal(isLintOnlyChange(["scripts/factory-verify.sh"]), false);
    assert.equal(
      isLintOnlyChange(["docs/guide.md", "scripts/lint-only-change.mjs"]),
      false,
    );
  });

  it("is false for a non-root or differently named TOML file", () => {
    assert.equal(isLintOnlyChange(["apps/web/Cargo.toml"]), false);
    assert.equal(isLintOnlyChange(["config/factory.toml"]), false);
    assert.equal(isLintOnlyChange(["driver.toml"]), false);
  });

  it("is false for an empty list", () => {
    assert.equal(isLintOnlyChange([]), false);
    assert.equal(isLintOnlyChange(["", "  "]), false);
  });

  it("is false when the changed set is undeterminable", () => {
    assert.equal(isLintOnlyChange(null), false);
    assert.equal(isLintOnlyChange(undefined), false);
  });
});

describe("lint-only-change CLI", () => {
  it("exits 0 for markdown paths given as arguments", () => {
    const result = runCli(["docs/guide.md", "README.md"], "");

    assert.equal(result.status, 0);
    assert.equal(result.stdout, "");
  });

  it("exits 0 for factory.toml alone", () => {
    const result = runCli(["factory.toml"], "");

    assert.equal(result.status, 0);
  });

  it("exits 0 for a markdown-only listing on stdin", () => {
    const result = runCli([], "docs/guide.md\nREADME.md\n");

    assert.equal(result.status, 0);
  });

  it("exits 0 for a listing holding factory.toml and markdown", () => {
    const result = runCli([], "factory.toml\ndocs/guide.md\n");

    assert.equal(result.status, 0);
  });

  it("exits 1 when the listing holds a non-markdown path", () => {
    const result = runCli([], "docs/guide.md\napps/web/src/index.ts\n");

    assert.equal(result.status, 1);
  });

  it("exits 1 for a listing mixing factory.toml with source", () => {
    const result = runCli([], "factory.toml\napps/web/src/app/page.tsx\n");

    assert.equal(result.status, 1);
  });

  it("exits 1 for an empty listing", () => {
    const result = runCli([], "");

    assert.equal(result.status, 1);
  });
});
