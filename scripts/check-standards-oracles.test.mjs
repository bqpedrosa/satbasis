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

  const fileEntries = Array.isArray(files)
    ? files.map((path) => [path, ""])
    : Object.entries(files ?? {});

  for (const [path, content] of fileEntries) {
    const file = join(root, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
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

const config = (body = SCHEMA, commands = 'verify = "true"') =>
  `[commands]\n${commands}\n\n[standards]\n${body}\n`;

const SCRIPTS = { lint: "biome check .", "test:unit": "turbo run test:unit" };

const context = {
  scripts: new Set(Object.keys(SCRIPTS)),
  exists: (path) => path === "scripts/check-boundaries.mjs",
  reachedScripts: new Set(Object.keys(SCRIPTS)),
  reachedFiles: new Set(["scripts/check-boundaries.mjs"]),
};

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("oracleIsKnown", () => {
  it("reads `review` however the sentence it was written in continues (#586)", () => {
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

  it("reads `—` as the rule nothing decides but a person (#586)", () => {
    assert.equal(oracleIsKnown("—", context), true);
  });

  it("reads each tool a gate in this repository runs (#586)", () => {
    for (const value of [
      "Biome `style/noEnum`.",
      'Biome `style/useConsistentTypeDefinitions` (`style: "type"`).',
      "Semgrep (`.semgrep/rules/satbasis-boundaries.yaml`).",
      "Semgrep (`satbasis.no-raw-process-env`).",
      "Vitest for the unit suite.",
      "Playwright for the browser cases.",
      "knip for the dead exports.",
    ]) {
      assert.equal(oracleIsKnown(value, context), true, value);
    }
  });

  it("reads a `pnpm <script>` the root package.json declares and the verify chain reaches (#586, #786)", () => {
    assert.equal(oracleIsKnown("`pnpm lint`.", context), true);
    assert.equal(oracleIsKnown("`pnpm test:unit`.", context), true);
  });

  it("reads a `node scripts/<file>.mjs` that is on disk and reached (#586, #786)", () => {
    const withScript = {
      scripts: new Set(),
      exists: (path) => path === "scripts/check-commits.mjs",
      reachedScripts: new Set(),
      reachedFiles: new Set(["scripts/check-commits.mjs"]),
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

  it("reads a bare scripts path the way it reads the command that runs it (#586, #786)", () => {
    assert.equal(
      oracleIsKnown(
        "`scripts/check-boundaries.mjs`, run by `pnpm lint`.",
        context,
      ),
      true,
    );
    assert.equal(oracleIsKnown("`scripts/gone.mjs`", context), false);
  });

  it("refuses a value that names nothing (#586)", () => {
    for (const value of [
      "process.",
      "process; the AI review gate.",
      "",
      "nobody",
    ]) {
      assert.equal(oracleIsKnown(value, context), false, value);
    }
  });

  it("refuses a script the root package.json does not declare (#586)", () => {
    assert.equal(oracleIsKnown("`pnpm check:nonexistent`.", context), false);
  });

  it("reads the tool by name, and not the word a rule id happens to carry (#586)", () => {
    assert.equal(
      oracleIsKnown(
        "Semgrep (`satbasis.no-raw-process-env`) — a rule id carrying `process`",
        context,
      ),
      true,
    );
    assert.equal(oracleIsKnown("biome `style/noEnum`", context), false);
  });
});

describe("scanDocument", () => {
  it("names the section a value the vocabulary does not know sits under (#586)", () => {
    const { findings, oracles, markers } = scanDocument(
      "CONTRIBUTING.md",
      document([
        "# Standard",
        "",
        "## Branch Naming Convention",
        "",
        "Oracle: process.",
        "",
        "## Commits",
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
      /CONTRIBUTING\.md, section "Branch Naming Convention", declares `Oracle: process\.`/,
    );
  });

  it("reports a value written before the first heading as the opening (#586)", () => {
    const { findings } = scanDocument(
      "CONTRIBUTING.md",
      document(["Oracle: process.", "", "## Commits"]),
      context,
    );

    assert.match(findings[0], /section "the lines before its first heading"/);
  });

  it("reads a `held by:` marker on a heading by the same rule (#586)", () => {
    const { findings, markers } = scanDocument(
      "CONTRIBUTING.md",
      document([
        "## Enums — held by: Biome style/noEnum",
        "",
        "Oracle: Biome `style/noEnum`.",
        "",
        "## Named Exports",
        "",
        "Oracle: `pnpm lint`.",
      ]),
      context,
    );

    assert.equal(markers, 1);
    assert.deepEqual(findings, []);
  });

  it("reads the tool a marker names, and not the rule id beside it (#586)", () => {
    const { findings, markers } = scanDocument(
      "CONTRIBUTING.md",
      document([
        "## Workspace Imports — held by: Semgrep `satbasis.boundaries`",
      ]),
      context,
    );

    assert.equal(markers, 1);
    assert.deepEqual(findings, []);
  });

  it("fails a marker that names nothing at all (#586)", () => {
    const { findings } = scanDocument(
      "CONTRIBUTING.md",
      document(["## Environment — held by: process"]),
      context,
    );

    assert.equal(findings.length, 1);
    assert.match(findings[0], /section "Environment", marks its heading/);
    assert.match(findings[0], /held by: process`/);
  });
});

describe("check-standards-oracles", () => {
  it("fails on a seeded `Oracle: process`, naming the file, the section and the value (#586)", () => {
    const root = rootFor({
      config: config(),
      manifest: SCRIPTS,
      documents: {
        "CONTRIBUTING.md": document([
          "## Enums — held by: Biome style/noEnum",
          "",
          "Oracle: Biome `style/noEnum`.",
          "",
          "## Environment Variable Validation",
          "",
          "Oracle: process.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /::error::CONTRIBUTING\.md, section "Environment Variable Validation", declares `Oracle: process\.`/,
    );
    assert.match(result.output, /name `review`, `—`, a `pnpm <script>`/);
    assert.match(result.output, /Biome, Semgrep, Playwright, Vitest, knip/);
  });

  it("passes once that line is removed (#586)", () => {
    const root = rootFor({
      config: config(),
      manifest: SCRIPTS,
      documents: {
        "CONTRIBUTING.md": document([
          "## Enums — held by: Biome style/noEnum",
          "",
          "Oracle: Biome `style/noEnum`.",
          "",
          "## Environment Variable Validation",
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

  it("passes a document that declares no oracle at all (#586)", () => {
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

  it("reads a `node scripts/<file>.mjs` against the tree it runs in (#586)", () => {
    const root = rootFor({
      config: config(SCHEMA, 'verify = "node scripts/check-commits.mjs"'),
      manifest: SCRIPTS,
      files: ["scripts/check-commits.mjs"],
      documents: {
        "CONTRIBUTING.md": document([
          "## Commit Messages",
          "",
          "Oracle: `node scripts/check-commits.mjs <base>..<head>`.",
          "",
          "## Gone",
          "",
          "Oracle: `node scripts/gone.mjs`.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /section "Gone", declares `Oracle: `node scripts\/gone\.mjs`\.`/,
    );
    assert.doesNotMatch(result.output, /section "Commit Messages"/);
  });

  it("fails closed when a document [standards] names cannot be read (#586)", () => {
    const root = rootFor({ config: config(), manifest: SCRIPTS });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /::error::CONTRIBUTING\.md is named by \[standards\] documents and cannot be read/,
    );
  });

  it("fails closed when factory.toml declares no [standards] table (#586)", () => {
    const root = rootFor({
      config: "[policy]\nautoApprove = true\n",
      manifest: SCRIPTS,
      documents: { "CONTRIBUTING.md": document(["# Standard"]) },
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /no \[standards\] table/);
  });

  it("fails closed when the root package.json cannot be read (#586)", () => {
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

  it("passes a pnpm oracle the verify command itself runs (#786)", () => {
    const root = rootFor({
      config: config(SCHEMA, 'verify = "pnpm lint"'),
      manifest: { lint: "biome check .", dev: "node dev.mjs" },
      documents: {
        "CONTRIBUTING.md": document([
          "## Linting — held by: pnpm lint",
          "",
          "Oracle: `pnpm lint`.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.doesNotMatch(result.output, /::error::/);
  });

  it("passes a node oracle the verify command itself runs (#786)", () => {
    const root = rootFor({
      config: config(SCHEMA, 'verify = "node scripts/verify.mjs"'),
      manifest: {},
      files: { "scripts/verify.mjs": "" },
      documents: {
        "CONTRIBUTING.md": document([
          "## Commits",
          "",
          "Oracle: `node scripts/verify.mjs`.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.doesNotMatch(result.output, /::error::/);
  });

  it("passes oracles reached through runner gates above and below the marker (#786)", () => {
    const root = rootFor({
      config: config(SCHEMA, 'verify = "bash scripts/factory-verify.sh {id}"'),
      manifest: { lint: "biome check ." },
      files: {
        "scripts/factory-verify.sh": document([
          "#!/usr/bin/env bash",
          "check unit node scripts/unit.mjs",
          "# BEGIN:project-gates",
          "check lint pnpm run lint",
          "check bare scripts/bare.mjs",
          "exit 0",
        ]),
        "scripts/unit.mjs": "",
        "scripts/bare.mjs": "",
      },
      documents: {
        "CONTRIBUTING.md": document([
          "## Unit — held by: node scripts/unit.mjs",
          "",
          "Oracle: `pnpm lint`.",
          "",
          "Oracle: `scripts/bare.mjs`.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.doesNotMatch(result.output, /::error::/);
  });

  it("follows a composed package-script chain from a runner gate (#616, #786)", () => {
    const root = rootFor({
      config: config(SCHEMA, 'verify = "bash scripts/factory-verify.sh {id}"'),
      manifest: {
        lint: "pnpm check:standards-window && npm run check:standards-oracles",
        "check:standards-window": "node scripts/check-standards-window.mjs",
        "check:standards-oracles": "node scripts/check-standards-oracles.mjs",
      },
      files: {
        "scripts/factory-verify.sh": document([
          "#!/usr/bin/env bash",
          "check lint pnpm run lint",
          "exit 0",
        ]),
        "scripts/check-standards-window.mjs": "",
        "scripts/check-standards-oracles.mjs": "",
      },
      documents: {
        "CONTRIBUTING.md": document([
          "## Window — held by: pnpm check:standards-window",
          "",
          "Oracle: `node scripts/check-standards-oracles.mjs`.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.doesNotMatch(result.output, /::error::/);
  });

  it("follows package scripts invoked by run-s and package managers (#786)", () => {
    const root = rootFor({
      config: config(SCHEMA, 'verify = "pnpm verify"'),
      manifest: {
        verify: "run-s check:a check:b",
        "check:a": "yarn check:c",
        "check:b": "bun run check:c",
        "check:c": "node scripts/check.mjs",
      },
      files: { "scripts/check.mjs": "" },
      documents: {
        "CONTRIBUTING.md": document([
          "## Check — held by: pnpm check:a",
          "",
          "Oracle: `node scripts/check.mjs`.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.doesNotMatch(result.output, /::error::/);
  });

  it("fails a pnpm oracle declared in package.json but not reached from verify (#786)", () => {
    const root = rootFor({
      config: config(SCHEMA, 'verify = "pnpm lint"'),
      manifest: { lint: "biome check .", dev: "node dev.mjs" },
      documents: {
        "CONTRIBUTING.md": document([
          "## Dev Server — held by: pnpm dev",
          "",
          "Oracle: `pnpm dev`.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /section "Dev Server", marks its heading `held by: pnpm dev`, which names `pnpm dev` but no gate reachable from the verify chain runs it/,
    );
    assert.match(
      result.output,
      /section "Dev Server", declares `Oracle: `pnpm dev`\.`, which names `pnpm dev` but no gate reachable from the verify chain runs it/,
    );
  });

  it("fails a node script on disk that no gate reachable from verify runs (#786)", () => {
    const root = rootFor({
      config: config(SCHEMA, 'verify = "pnpm lint"'),
      manifest: { lint: "biome check ." },
      files: { "scripts/gone.mjs": "" },
      documents: {
        "CONTRIBUTING.md": document([
          "## Gone",
          "",
          "Oracle: `node scripts/gone.mjs`.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /section "Gone", declares `Oracle: `node scripts\/gone\.mjs`\.`, which names `node scripts\/gone\.mjs` but no gate reachable from the verify chain runs it/,
    );
  });

  it("fails a script removed from lint after being defined (#786)", () => {
    const root = rootFor({
      config: config(SCHEMA, 'verify = "bash scripts/factory-verify.sh {id}"'),
      manifest: {
        lint: "biome check .",
        "check:foo": "node scripts/check-foo.mjs",
      },
      files: {
        "scripts/factory-verify.sh": document([
          "#!/usr/bin/env bash",
          "check lint pnpm run lint",
          "exit 0",
        ]),
        "scripts/check-foo.mjs": "",
      },
      documents: {
        "CONTRIBUTING.md": document(["## Foo — held by: pnpm check:foo"]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /section "Foo", marks its heading `held by: pnpm check:foo`, which names `pnpm check:foo` but no gate reachable from the verify chain runs it/,
    );
  });

  it("fails closed when [commands] verify is missing or unreadable (#786)", () => {
    for (const invalid of [
      {
        config: `[standards]\n${SCHEMA}\n`,
        expected: /has no \[commands\] table/,
      },
      {
        config: `[commands]\nverify = 12\n\n[standards]\n${SCHEMA}\n`,
        expected: /\[commands\] verify is not a string/,
      },
      {
        config: `[commands]\nverify = "unterminated\n\n[standards]\n${SCHEMA}\n`,
        expected: /\[commands\] verify is not a string/,
      },
      {
        config: `[commands]\nchange = "true"\n\n[standards]\n${SCHEMA}\n`,
        expected: /has no \[commands\] verify/,
      },
    ]) {
      const root = rootFor({
        config: invalid.config,
        manifest: { lint: "biome check ." },
        documents: {
          "CONTRIBUTING.md": document(["## Lint", "", "Oracle: `pnpm lint`."]),
        },
      });

      const result = run(root);

      assert.equal(result.status, 1, invalid.config);
      assert.match(result.output, invalid.expected, invalid.config);
    }
  });

  it("fails closed when the verify chain cannot be resolved (#786)", () => {
    const missingRunner = rootFor({
      config: config(SCHEMA, 'verify = "bash scripts/missing-runner.sh {id}"'),
      manifest: { lint: "biome check ." },
      documents: {
        "CONTRIBUTING.md": document(["## Lint", "", "Oracle: `pnpm lint`."]),
      },
    });

    const missingRunnerResult = run(missingRunner);

    assert.equal(missingRunnerResult.status, 1);
    assert.match(
      missingRunnerResult.output,
      /::error::.*missing-runner\.sh.*cannot be read/,
    );

    const missingScript = rootFor({
      config: config(SCHEMA, 'verify = "pnpm lint"'),
      manifest: {},
      documents: {
        "CONTRIBUTING.md": document(["## Lint", "", "Oracle: `pnpm lint`."]),
      },
    });

    const missingScriptResult = run(missingScript);

    assert.equal(missingScriptResult.status, 1);
    assert.match(
      missingScriptResult.output,
      /::error::.*declares no `lint` script/,
    );
  });

  it("passes an oracle only [commands] commitCheck reaches (#787)", () => {
    const root = rootFor({
      config: config(
        SCHEMA,
        'verify = "true"\ncommitCheck = "node scripts/check-commits.mjs --stdin {file} < {file}"',
      ),
      manifest: SCRIPTS,
      files: ["scripts/check-commits.mjs"],
      documents: {
        "CONTRIBUTING.md": document([
          "## Commit Messages — held by: node scripts/check-commits.mjs",
          "",
          "Oracle: `node scripts/check-commits.mjs <base>..<head>`.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.doesNotMatch(result.output, /::error::/);
  });

  it("passes oracles only [commands] validate reaches (#787)", () => {
    const root = rootFor({
      config: config(
        SCHEMA,
        'verify = "true"\nvalidate = "pnpm check:commits && pnpm check:pr --run {id}"',
      ),
      manifest: {
        "check:commits": "node scripts/check-commits.mjs",
        "check:pr": "node scripts/check-pull-request.mjs",
      },
      files: ["scripts/check-commits.mjs", "scripts/check-pull-request.mjs"],
      documents: {
        "CONTRIBUTING.md": document([
          "## Commits — held by: pnpm check:commits",
          "",
          "Oracle: `node scripts/check-pull-request.mjs`.",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.doesNotMatch(result.output, /::error::/);
  });

  it("passes a workspace script a filtered exec runs (#787)", () => {
    for (const workspace of [
      'packages: ["apps/*"]\n',
      'packages:\n  - "apps/*"\n',
    ]) {
      const root = rootFor({
        config: config(
          SCHEMA,
          'verify = "bash scripts/factory-verify.sh {id}"',
        ),
        manifest: {
          ...SCRIPTS,
          "test:integration": "turbo run test:integration",
        },
        files: {
          "scripts/factory-verify.sh": document([
            "#!/usr/bin/env bash",
            "check integration pnpm --filter @satbasis/web exec playwright test --reporter=json",
            "exit 0",
          ]),
          "pnpm-workspace.yaml": workspace,
          "apps/web/package.json": JSON.stringify({
            name: "@satbasis/web",
            scripts: { "test:integration": "playwright test" },
          }),
        },
        documents: {
          "CONTRIBUTING.md": document([
            "## Integration — held by: pnpm test:integration",
            "",
            "Oracle: `pnpm test:integration`.",
          ]),
        },
      });

      const result = run(root);

      assert.equal(result.status, 0, workspace);
      assert.doesNotMatch(result.output, /::error::/);
    }
  });

  it("fails a workspace oracle when the filtered exec matches no script name (#787)", () => {
    const setup = (scripts) =>
      rootFor({
        config: config(
          SCHEMA,
          'verify = "bash scripts/factory-verify.sh {id}"',
        ),
        manifest: {
          ...SCRIPTS,
          "test:integration": "turbo run test:integration",
        },
        files: {
          "scripts/factory-verify.sh": document([
            "#!/usr/bin/env bash",
            "check integration pnpm --filter @satbasis/web exec playwright test --reporter=json",
            "exit 0",
          ]),
          "pnpm-workspace.yaml": document(["packages:", '  - "apps/*"']),
          "apps/web/package.json": JSON.stringify({
            name: "@satbasis/web",
            scripts,
          }),
        },
        documents: {
          "CONTRIBUTING.md": document([
            "## Integration",
            "",
            "Oracle: `pnpm test:integration`.",
          ]),
        },
      });

    for (const scripts of [
      { "test:e2e": "playwright test" },
      { "test:integration": "vitest" },
    ]) {
      const result = run(setup(scripts));

      assert.equal(result.status, 1);
      assert.match(
        result.output,
        /section "Integration", declares `Oracle: `pnpm test:integration`\.`, which names `pnpm test:integration` but no gate reachable from the verify chain runs it/,
      );
    }
  });

  it("fails closed when [commands] commitCheck or validate is unreadable (#787)", () => {
    for (const invalid of [
      {
        commands: 'verify = "true"\ncommitCheck = 12',
        expected: /\[commands\] commitCheck is not a string/,
      },
      {
        commands: 'verify = "true"\ncommitCheck = "unterminated',
        expected: /\[commands\] commitCheck is not a string/,
      },
      {
        commands: 'verify = "true"\nvalidate = 12',
        expected: /\[commands\] validate is not a string/,
      },
      {
        commands: 'verify = "true"\nvalidate = "unterminated',
        expected: /\[commands\] validate is not a string/,
      },
      {
        commands:
          'verify = "true"\ncommitCheck = "true"\ncommitCheck = "false"',
        expected: /\[commands\] commitCheck is not a single readable value/,
      },
      {
        commands: 'verify = "true"\nvalidate = "true"\nvalidate = "false"',
        expected: /\[commands\] validate is not a single readable value/,
      },
    ]) {
      const root = rootFor({
        config: config(SCHEMA, invalid.commands),
        manifest: SCRIPTS,
        documents: {
          "CONTRIBUTING.md": document(["## Lint", "", "Oracle: `pnpm lint`."]),
        },
      });

      const result = run(root);

      assert.equal(result.status, 1, invalid.commands);
      assert.match(result.output, invalid.expected, invalid.commands);
    }
  });
});
