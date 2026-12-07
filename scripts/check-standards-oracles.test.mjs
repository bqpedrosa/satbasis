import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { oracleIsKnown, scanDocument } from "./check-standards-oracles.mjs";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-standards-oracles.mjs",
);

const roots = [];

const rootFor = ({ config, documents, manifest, files }) => {
  const root = mkdtempSync(join(tmpdir(), "check-standards-oracles-"));

  roots.push(root);

  if (config !== undefined) {
    writeFileSync(join(root, "factory.toml"), config);
  }

  if (manifest !== undefined) {
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({ name: "fixture", scripts: manifest }),
    );
  }

  for (const [path, content] of Object.entries(documents ?? {})) {
    const file = join(root, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }

  for (const path of files ?? []) {
    const file = join(root, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, "");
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

const document = (lines) => `${lines.join("\n")}\n`;

const SCHEMA = 'documents = ["CONTRIBUTING.md"]';

const config = (body = SCHEMA) => `[standards]\n${body}\n`;

const SCRIPTS = { lint: "biome check .", "test:unit": "turbo run test:unit" };

const context = {
  scripts: new Set(Object.keys(SCRIPTS)),
  exists: (path) => path === "scripts/check-boundaries.mjs",
};

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("oracleIsKnown", () => {
  it("reads `review` however the sentence it was written in continues", () => {
    for (const value of [
      "review",
      "review.",
      "review; the criteria live on the ticket (§3.1).",
      "review — a person reads the round's reply.",
      "review, with the barrel rule enforced by `scripts/check-boundaries.mjs`.",
    ]) {
      assert.equal(oracleIsKnown(value, context), true, value);
    }
  });

  it("reads `—` as the rule nothing decides but a person", () => {
    assert.equal(oracleIsKnown("—", context), true);
  });

  it("reads each tool a gate in this repository runs", () => {
    for (const value of [
      "Biome `style/noEnum`.",
      'Biome `style/useConsistentTypeDefinitions` (`style: "type"`).',
      "Semgrep (`.semgrep/rules/zk-sats-boundaries.yaml`).",
      "Semgrep (`zk-sats.no-raw-process-env`).",
      "Vitest for the unit suite.",
      "Playwright for the browser cases.",
      "knip for the dead exports.",
    ]) {
      assert.equal(oracleIsKnown(value, context), true, value);
    }
  });

  it("reads a `pnpm <script>` the root package.json declares", () => {
    assert.equal(oracleIsKnown("`pnpm lint`.", context), true);
    assert.equal(oracleIsKnown("`pnpm test:unit`.", context), true);
  });

  it("reads a `node scripts/<file>.mjs` that is on disk", () => {
    const withScript = {
      scripts: new Set(),
      exists: (path) => path === "scripts/check-commits.mjs",
    };

    assert.equal(
      oracleIsKnown(
        "`node scripts/check-commits.mjs <base>..<head>`, run as `pnpm check:commits`.",
        withScript,
      ),
      true,
    );
    assert.equal(oracleIsKnown("`node scripts/gone.mjs`", withScript), false);
    assert.equal(
      oracleIsKnown("`node ../../bin/check.mjs`", withScript),
      false,
    );
  });

  it("reads a bare scripts path the way it reads the command that runs it", () => {
    assert.equal(
      oracleIsKnown(
        "`scripts/check-boundaries.mjs`, run by `pnpm lint`.",
        context,
      ),
      true,
    );
    assert.equal(oracleIsKnown("`scripts/gone.mjs`", context), false);
  });

  it("refuses a value that names nothing", () => {
    for (const value of [
      "process.",
      "process; the AI review gate.",
      "",
      "nobody",
    ]) {
      assert.equal(oracleIsKnown(value, context), false, value);
    }
  });

  it("refuses a script the root package.json does not declare", () => {
    assert.equal(oracleIsKnown("`pnpm check:nonexistent`.", context), false);
  });

  it("reads the tool by name, and not the word a rule id happens to carry", () => {
    assert.equal(
      oracleIsKnown(
        "Semgrep (`zk-sats.no-raw-process-env`) — a rule id carrying `process`",
        context,
      ),
      true,
    );
    assert.equal(oracleIsKnown("biome `style/noEnum`", context), false);
  });
});

describe("scanDocument", () => {
  it("names the section a value the vocabulary does not know sits under", () => {
    const { findings, oracles, markers } = scanDocument(
      "CONTRIBUTING.md",
      document([
        "# Standard",
        "",
        "## 1. Branch Naming Convention",
        "",
        "Oracle: process.",
        "",
        "## 2. Commits",
        "",
        "Oracle: review.",
      ]),
      context,
    );

    assert.equal(oracles, 2);
    assert.equal(markers, 0);
    assert.equal(findings.length, 1);
    assert.match(
      findings[0],
      /CONTRIBUTING\.md, section "1\. Branch Naming Convention", declares `Oracle: process\.`/,
    );
  });

  it("reports a value written before the first heading as the opening", () => {
    const { findings } = scanDocument(
      "CONTRIBUTING.md",
      document(["Oracle: process.", "", "## 1. Commits"]),
      context,
    );

    assert.match(findings[0], /section "the lines before its first heading"/);
  });

  it("reads a `held by:` marker on a heading by the same rule", () => {
    const { findings, markers } = scanDocument(
      "CONTRIBUTING.md",
      document([
        "## 4.5 Enums — held by: Biome style/noEnum",
        "",
        "Oracle: Biome `style/noEnum`.",
        "",
        "## 4.6 Named Exports",
        "",
        "Oracle: `pnpm lint`.",
      ]),
      context,
    );

    assert.equal(markers, 1);
    assert.deepEqual(findings, []);
  });

  it("reads the tool a marker names, and not the rule id beside it", () => {
    const { findings, markers } = scanDocument(
      "CONTRIBUTING.md",
      document([
        "## 5.2 Workspace Imports — held by: Semgrep `zk-sats.boundaries`",
      ]),
      context,
    );

    assert.equal(markers, 1);
    assert.deepEqual(findings, []);
  });

  it("fails a marker that names nothing at all", () => {
    const { findings } = scanDocument(
      "CONTRIBUTING.md",
      document(["## 5.5 Environment — held by: process"]),
      context,
    );

    assert.equal(findings.length, 1);
    assert.match(findings[0], /section "5\.5 Environment", marks its heading/);
    assert.match(findings[0], /held by: process`/);
  });
});

describe("check-standards-oracles", () => {
  it("fails on a seeded `Oracle: process`, naming the file, the section and the value", () => {
    const root = rootFor({
      config: config(),
      manifest: SCRIPTS,
      documents: {
        "CONTRIBUTING.md": document([
          "## 4.5 Enums — held by: Biome style/noEnum",
          "",
          "Oracle: Biome `style/noEnum`.",
          "",
          "## 5.5 Environment Variable Validation",
          "",
          "Oracle: process.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /::error::CONTRIBUTING\.md, section "5\.5 Environment Variable Validation", declares `Oracle: process\.`/,
    );
    assert.match(result.output, /name `review`, `—`, a `pnpm <script>`/);
    assert.match(result.output, /Biome, Semgrep, Playwright, Vitest, knip/);
  });

  it("passes once that line is removed", () => {
    const root = rootFor({
      config: config(),
      manifest: SCRIPTS,
      documents: {
        "CONTRIBUTING.md": document([
          "## 4.5 Enums — held by: Biome style/noEnum",
          "",
          "Oracle: Biome `style/noEnum`.",
          "",
          "## 5.5 Environment Variable Validation",
          "",
          "Oracle: review.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(
      result.output,
      /standards-oracles: CONTRIBUTING\.md names 2 Oracle line\(s\) and 1 held-by marker\(s\), every one naming a gate, a review or a person\./,
    );
  });

  it("passes a document that declares no oracle at all", () => {
    const root = rootFor({
      config: config(),
      manifest: SCRIPTS,
      documents: { "CONTRIBUTING.md": document(["# Standard", "", "A rule."]) },
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(
      result.output,
      /names 0 Oracle line\(s\) and 0 held-by marker\(s\)/,
    );
  });

  it("reads a `node scripts/<file>.mjs` against the tree it runs in", () => {
    const root = rootFor({
      config: config(),
      manifest: SCRIPTS,
      files: ["scripts/check-commits.mjs"],
      documents: {
        "CONTRIBUTING.md": document([
          "## 2.2 Commit Messages",
          "",
          "Oracle: `node scripts/check-commits.mjs <base>..<head>`.",
          "",
          "## 2.3 Gone",
          "",
          "Oracle: `node scripts/gone.mjs`.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /section "2\.3 Gone", declares `Oracle: `node scripts\/gone\.mjs`\.`/,
    );
    assert.doesNotMatch(result.output, /section "2\.2 Commit Messages"/);
  });

  it("fails closed when a document [standards] names cannot be read", () => {
    const root = rootFor({ config: config(), manifest: SCRIPTS });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /::error::CONTRIBUTING\.md is named by \[standards\] documents and cannot be read/,
    );
  });

  it("fails closed when factory.toml declares no [standards] table", () => {
    const root = rootFor({
      config: "[policy]\nautoApprove = true\n",
      manifest: SCRIPTS,
      documents: { "CONTRIBUTING.md": document(["# Standard"]) },
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /no \[standards\] table/);
  });

  it("fails closed when the root package.json cannot be read", () => {
    const root = rootFor({
      config: config(),
      documents: { "CONTRIBUTING.md": document(["# Standard"]) },
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /::error::cannot read package\.json, which is where a `pnpm <script>` oracle is looked up/,
    );
  });
});
