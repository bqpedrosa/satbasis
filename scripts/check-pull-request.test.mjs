import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-pull-request.mjs",
);

const roots = [];

const TITLE =
  "fix(web): give an unreachable chain upstream its own failure code";

const PATCH = [
  "diff --git a/apps/web/src/lib/chain/chain-query.adapter.ts b/apps/web/src/lib/chain/chain-query.adapter.ts",
  "index 1111111..2222222 100644",
  "--- a/apps/web/src/lib/chain/chain-query.adapter.ts",
  "+++ b/apps/web/src/lib/chain/chain-query.adapter.ts",
  "@@ -1 +1 @@",
  "-const a = 1;",
  "+const a = 2;",
  "",
].join("\n");

const DOCS_PATCH = [
  "diff --git a/docs/design/glossary.md b/docs/design/glossary.md",
  "index 3333333..4444444 100644",
  "--- a/docs/design/glossary.md",
  "+++ b/docs/design/glossary.md",
  "@@ -1 +1 @@",
  "-old",
  "+new",
  "",
].join("\n");

const CRITERIA = [
  "## Acceptance criteria",
  "",
  "- [ ] the adapter keeps the code (unit)",
  "- [x] the copy names no payload (review)",
  "",
  "## Out of scope",
  "",
  "- nothing",
  "",
].join("\n");

const NO_CRITERIA = [
  "## What is wrong",
  "",
  "The code is folded into another one.",
  "",
  "## Acceptance criteria",
  "",
  "| criterion | oracle |",
  "| --- | --- |",
  "| the adapter keeps the code | unit |",
  "",
].join("\n");

const issue = (number, body) =>
  JSON.stringify({
    number,
    title: "ticket",
    body,
    url: "https://example.test",
  });

const run = (directory, name, content) => {
  writeFileSync(join(directory, name), content);
};

/** A run's record on disk: `.factory/runs/<id>/`, the four files the delivery
 * path reads, written the shapes the engine writes them in. */
const writeRun = ({
  id = "424",
  title = TITLE,
  patch = PATCH,
  description = NO_CRITERIA,
  ticket = 424,
} = {}) => {
  const root = mkdtempSync(join(tmpdir(), "check-pull-request-"));
  roots.push(root);

  const directory = join(root, ".factory", "runs", id);
  mkdirSync(directory, { recursive: true });
  run(directory, "pr-title.txt", `${title}\n`);
  run(directory, "pr-body.md", description);
  run(directory, "diff.patch", patch);
  if (ticket !== null) {
    run(
      directory,
      "change.md",
      JSON.stringify({ number: ticket, title: "ticket", body: "", url: "" }),
    );
  }

  const ticketJson = join(root, "issue.json");
  writeFileSync(ticketJson, issue(ticket ?? 0, NO_CRITERIA));

  return { root, directory, ticketJson };
};

const check = (root, args) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...args], {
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

describe("check-pull-request, a run's delivery", () => {
  it("fails a source-touching change whose ticket states no criteria", () => {
    const { root, ticketJson } = writeRun();

    const result = check(root, ["--run", "424", "--ticket", ticketJson]);

    assert.equal(result.status, 1);
    assert.match(result.output, /the ticket #424 states no acceptance/);
    assert.match(result.output, /reads the ticket's items/);
    assert.doesNotMatch(result.output, /Spec axis/);
    assert.doesNotMatch(result.output, /commands\.change|factory\.toml/);
  });

  it("passes the same change once the ticket states the criteria", () => {
    const { root, ticketJson } = writeRun();
    writeFileSync(ticketJson, issue(424, CRITERIA));

    const result = check(root, ["--run", "424", "--ticket", ticketJson]);

    assert.equal(result.status, 0);
    assert.match(result.output, /with acceptance criteria in ticket #424/);
  });

  it("reads the description, not the ticket, when the run names no ticket", () => {
    const { root, ticketJson } = writeRun({
      id: "pr-198",
      ticket: null,
      description: CRITERIA,
    });

    const result = check(root, ["--run", "pr-198", "--ticket", ticketJson]);

    assert.equal(result.status, 0);
    assert.match(result.output, /names no ticket/);
  });

  it("fails the run whose title breaks the convention", () => {
    const { root, ticketJson } = writeRun({
      title: "fix(web): fix the adapter.",
    });
    writeFileSync(ticketJson, issue(424, CRITERIA));

    const result = check(root, ["--run", "424", "--ticket", ticketJson]);

    assert.equal(result.status, 1);
    assert.match(result.output, /the title description ends with a period/);
  });

  it("owes no criteria for a change that touches no source", () => {
    const { root, ticketJson } = writeRun({ patch: DOCS_PATCH });

    const result = check(root, ["--run", "424", "--ticket", ticketJson]);

    assert.equal(result.status, 0);
    assert.match(result.output, /No source file changed/);
  });

  it("refuses a run with no diff to read", () => {
    const { root, directory, ticketJson } = writeRun();
    rmSync(join(directory, "diff.patch"));

    const result = check(root, ["--run", "424", "--ticket", ticketJson]);

    assert.equal(result.status, 1);
    assert.match(result.output, /records no diff\.patch/);
  });
});

describe("check-pull-request, a pull request", () => {
  const writePullRequest = ({
    body = CRITERIA,
    files = ["scripts/x.mjs"],
  } = {}) => {
    const root = mkdtempSync(join(tmpdir(), "check-pull-request-"));
    roots.push(root);

    const path = join(root, "pull-request.json");
    writeFileSync(
      path,
      JSON.stringify({
        title: TITLE,
        body,
        files: files.map((file) => ({ path: file })),
      }),
    );

    return { root, path };
  };

  it("passes a source-touching pull request whose description states them", () => {
    const { root, path } = writePullRequest();

    const result = check(root, [path]);

    assert.equal(result.status, 0);
    assert.match(result.output, /Pull request title and description conform/);
  });

  it("fails a source-touching pull request whose description states none", () => {
    const { root, path } = writePullRequest({ body: NO_CRITERIA });

    const result = check(root, [path]);

    assert.equal(result.status, 1);
    assert.match(result.output, /the description states no acceptance/);
    assert.match(result.output, /pull_request_template\.md/);
  });

  it("owes no criteria for a pull request that touches no source", () => {
    const { root, path } = writePullRequest({
      body: "",
      files: ["docs/agents/README.md"],
    });

    const result = check(root, [path]);

    assert.equal(result.status, 0);
    assert.match(result.output, /No source file changed/);
  });
});

describe("check-pull-request, options", () => {
  it("refuses --ticket without --run", () => {
    const { root, ticketJson } = writeRun();

    const result = check(root, ["--ticket", ticketJson]);

    assert.equal(result.status, 1);
    assert.match(result.output, /--ticket only means something with --run/);
  });
});
