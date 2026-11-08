import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  missingFromReport,
  selectChanged,
  staleEvidence,
  uncoveredFiles,
  uncoveredMutants,
} from "./lib/mutation-evidence.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SCRIPT = join(HERE, "mutation-evidence.mjs");
const PACKAGES = JSON.parse(
  readFileSync(join(HERE, "lib/mutation-packages.json"), "utf8"),
);

const SOURCE = "packages/core/src/wallet/thing.ts";
const REPORT = "packages/core/reports/mutation/pull-request.json";

const roots = [];

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

// A git hook hands its children a GIT_DIR naming the repository being pushed, so a
// fixture that inherits it commits into the caller's repository: the init is a no-op
// there and the fixture's commits land on the caller's branch. The fixture's git sees
// only the repository the fixture made.
const INHERITED_GIT_VARIABLES = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_OBJECT_DIRECTORY",
  "GIT_COMMON_DIR",
];

const alone = () => {
  const environment = { ...process.env };
  for (const name of INHERITED_GIT_VARIABLES) delete environment[name];
  return environment;
};

const git = (cwd, args) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: "pipe",
    env: alone(),
  }).trim();

/** A repository with one commit, so a change has a base to be selected against. */
const repository = (committed, changed = {}) => {
  const root = mkdtempSync(join(tmpdir(), "mutation-evidence-"));
  roots.push(root);

  const write = (name, source) => {
    mkdirSync(join(root, dirname(name)), { recursive: true });
    writeFileSync(join(root, name), source);
  };

  git(root, ["init", "-q", "-b", "main"]);
  for (const [name, source] of Object.entries(committed)) write(name, source);
  git(root, ["add", "-A"]);
  git(root, [
    "-c",
    "user.email=test@example.com",
    "-c",
    "user.name=test",
    "commit",
    "-qm",
    "base",
  ]);
  const base = git(root, ["rev-parse", "HEAD"]);
  for (const [name, source] of Object.entries(changed)) write(name, source);

  return { root, base, write };
};

const run = (root, args = []) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...args], {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
      env: alone(),
    });
    return { code: 0, stdout, stderr: "" };
  } catch (error) {
    return {
      code: error.status ?? 1,
      stdout: String(error.stdout ?? ""),
      stderr: String(error.stderr ?? ""),
    };
  }
};

describe("the fixture repository", () => {
  it("commits into the repository it made, not the one a hook handed it", () => {
    const caller = mkdtempSync(join(tmpdir(), "mutation-caller-"));
    roots.push(caller);
    const inCaller = (args) =>
      execFileSync("git", args, {
        cwd: caller,
        encoding: "utf8",
        stdio: "pipe",
        env: alone(),
      }).trim();

    inCaller(["init", "-q", "-b", "main"]);
    inCaller([
      "-c",
      "user.email=caller@example.com",
      "-c",
      "user.name=caller",
      "commit",
      "-q",
      "--allow-empty",
      "-m",
      "caller",
    ]);
    const head = inCaller(["rev-parse", "HEAD"]);

    const handed = { GIT_DIR: join(caller, ".git"), GIT_WORK_TREE: caller };
    const saved = Object.entries(handed).map(([name]) => [
      name,
      process.env[name],
    ]);
    Object.assign(process.env, handed);
    try {
      repository({ [SOURCE]: "export const a = 1;\n" });
    } finally {
      for (const [name, value] of saved) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }

    assert.equal(inCaller(["rev-parse", "HEAD"]), head);
    assert.equal(inCaller(["status", "--porcelain"]), "");
  });
});

const reportFor = (source, mutants = []) => ({
  files: { "src/wallet/thing.ts": { source, mutants } },
});

describe("selectChanged", () => {
  it("selects a changed source the package mutates and strips its directory", () => {
    const selected = selectChanged(PACKAGES, [SOURCE]);

    assert.equal(selected.length, 1);
    assert.equal(selected[0].dir, "packages/core");
    assert.deepEqual(selected[0].files, ["src/wallet/thing.ts"]);
  });

  it("leaves tests, barrels, declarations and excluded paths alone", () => {
    const selected = selectChanged(PACKAGES, [
      "packages/core/src/wallet/thing.test.ts",
      "packages/core/src/wallet/index.ts",
      "packages/core/src/contract/address.ts",
      "packages/core/src/fixtures/wallet.ts",
      "apps/web/src/components/thing.tsx",
      "apps/api/src/lib/env.ts",
    ]);

    assert.deepEqual(selected, []);
  });

  it("selects a web route's own logic and leaves its components alone", () => {
    const selected = selectChanged(PACKAGES, [
      "apps/web/src/app/(app)/activity/_lib/activity.ts",
      "apps/web/src/app/(app)/_lib/use-backup-warnings.ts",
      "apps/web/src/app/(app)/activity/_components/ledger-table.tsx",
      "apps/web/src/app/(app)/_components/range-ticks.ts",
      "apps/web/src/app/(app)/activity/page.tsx",
      "apps/web/src/app/layout.tsx",
    ]);

    assert.equal(selected.length, 1);
    assert.equal(selected[0].slug, "web");
    assert.deepEqual(selected[0].files, [
      "src/app/(app)/activity/_lib/activity.ts",
      "src/app/(app)/_lib/use-backup-warnings.ts",
    ]);
  });
});

describe("the rules", () => {
  it("reports only the mutants no test executed", () => {
    const uncovered = uncoveredMutants({
      files: {
        "src/wallet/thing.ts": {
          mutants: [
            { status: "Killed", location: { start: { line: 1 } } },
            { status: "Survived", location: { start: { line: 2 } } },
            { status: "NoCoverage", location: { start: { line: 3 } } },
          ],
        },
      },
    });

    assert.deepEqual(uncovered, [{ file: "src/wallet/thing.ts", line: 3 }]);
  });

  it("names a file once however many of its mutants no test executes", () => {
    const files = uncoveredFiles({
      files: {
        "src/wallet/thing.ts": {
          mutants: [
            { status: "NoCoverage", location: { start: { line: 3 } } },
            { status: "Killed", location: { start: { line: 4 } } },
            { status: "NoCoverage", location: { start: { line: 9 } } },
          ],
        },
        "src/wallet/other.ts": {
          mutants: [{ status: "Killed", location: { start: { line: 2 } } }],
        },
      },
    });

    assert.deepEqual(files, ["src/wallet/thing.ts"]);
  });

  it("names the changed files the report omits", () => {
    assert.deepEqual(
      missingFromReport({ files: {} }, ["src/wallet/thing.ts"]),
      ["src/wallet/thing.ts"],
    );
  });

  it("treats a report written from other source as stale", () => {
    const stale = staleEvidence(
      reportFor("const a = 1;\n"),
      ["src/wallet/thing.ts"],
      () => "const a = 2;\n",
    );

    assert.deepEqual(stale, ["src/wallet/thing.ts"]);
  });

  it("accepts a report whose recorded source is the source on disk", () => {
    const current = staleEvidence(
      reportFor("const a = 1;\n"),
      ["src/wallet/thing.ts"],
      () => "const a = 1;\n",
    );

    assert.deepEqual(current, []);
  });
});

describe("the check", () => {
  it("fails a changed source with no report, naming the run that produces one", () => {
    const { root, base } = repository(
      { [SOURCE]: "export const a = 1;\n" },
      { [SOURCE]: "export const a = 2;\n" },
    );

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.match(result.stderr, /no mutation report/);
    assert.match(
      result.stderr,
      /stryker\.pull-request\.config\.json --mutate "src\/wallet\/thing\.ts"/,
    );
  });

  it("passes when the report is current and covers the change", () => {
    const source = "export const a = 2;\n";
    const { root, base, write } = repository(
      { [SOURCE]: "export const a = 1;\n" },
      { [SOURCE]: source },
    );
    write(
      REPORT,
      JSON.stringify(
        reportFor(source, [
          { status: "Killed", location: { start: { line: 1 } } },
        ]),
      ),
    );

    const result = run(root, [base]);

    assert.equal(result.code, 0);
    assert.match(result.stdout, /Mutation evidence: current/);
  });

  it("fails a report inherited from an earlier tree", () => {
    const { root, base, write } = repository(
      { [SOURCE]: "export const a = 1;\n" },
      { [SOURCE]: "export const a = 2;\n" },
    );
    write(REPORT, JSON.stringify(reportFor("export const a = 1;\n")));

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.match(result.stderr, /is not the source/);
  });

  it("fails changed code no test executes", () => {
    const source = "export const a = 2;\n";
    const { root, base, write } = repository(
      { [SOURCE]: "export const a = 1;\n" },
      { [SOURCE]: source },
    );
    write(
      REPORT,
      JSON.stringify(
        reportFor(source, [
          { status: "NoCoverage", location: { start: { line: 1 } } },
        ]),
      ),
    );

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.match(
      result.stderr,
      /src\/wallet\/thing\.ts:1 is changed code no test executes/,
    );
  });

  it("asks for nothing when the change only deletes a mutated source", () => {
    const { root, base } = repository({ [SOURCE]: "export const a = 1;\n" });
    rmSync(join(root, SOURCE));

    const result = run(root, [base]);

    assert.equal(result.code, 0);
    assert.match(result.stdout, /no changed sources to cover/);
  });

  it("reports a report recorded against a deleted source as stale", () => {
    const source = "export const a = 2;\n";
    const gone = "packages/core/src/wallet/gone.ts";
    const { root, base, write } = repository(
      { [SOURCE]: "export const a = 1;\n", [gone]: "export const b = 1;\n" },
      { [SOURCE]: source },
    );
    rmSync(join(root, gone));
    write(
      REPORT,
      JSON.stringify({
        files: {
          "src/wallet/thing.ts": { source, mutants: [] },
          "src/wallet/gone.ts": { source: "export const b = 1;\n" },
        },
      }),
    );

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.match(result.stderr, /src\/wallet\/gone\.ts is not the source/);
    assert.doesNotMatch(result.stderr, /ENOENT/);
  });

  it("asks for nothing when the change touches no mutated source", () => {
    const { root, base } = repository(
      { [SOURCE]: "export const a = 1;\n" },
      { "packages/core/src/wallet/thing.test.ts": "it('x');\n" },
    );

    const result = run(root, [base]);

    assert.equal(result.code, 0);
    assert.match(result.stdout, /no changed sources to cover/);
  });
});

describe("the pull-request workflows", () => {
  const value = (text, key) => {
    const match = new RegExp(`^\\s*${key}:\\s*"?([^"\\n]+)"?$`, "m").exec(text);
    assert.notEqual(match, null, `${key} is missing from the workflow`);
    return match[1].trim().replace(/\\\\/g, "\\");
  };

  for (const slug of ["core", "api", "web"]) {
    it(`pass ${slug}'s own selection, so the two copies cannot drift`, () => {
      const text = readFileSync(
        join(ROOT, `.github/workflows/mutation-pr-${slug}.yml`),
        "utf8",
      );
      const entry = PACKAGES.find((candidate) => candidate.slug === slug);

      assert.notEqual(entry, undefined, `${slug} is not in the package list`);
      assert.equal(value(text, "dir"), entry.dir);
      assert.equal(value(text, "includePattern"), entry.include);
      assert.equal(value(text, "excludePattern"), entry.exclude);
    });
  }

  it("select through the shared rule, so a removed source is mutated by nobody", () => {
    const { root, base, write } = repository({
      "apps/api/src/features/portfolio/portfolio.route.ts":
        "export const route = 1;\n",
      "apps/api/src/features/portfolio/portfolio.service.ts":
        "export const service = 1;\n",
    });
    const api = PACKAGES.find((candidate) => candidate.slug === "api");

    rmSync(join(root, "apps/api/src/features/portfolio/portfolio.route.ts"));
    write(
      "apps/api/src/features/portfolio/portfolio.service.ts",
      "export const service = 2;\n",
    );
    git(root, [
      "-c",
      "user.email=test@example.com",
      "-c",
      "user.name=test",
      "commit",
      "-qam",
      "delete the route and change the service",
    ]);

    const stdout = execFileSync(
      process.execPath,
      [
        join(ROOT, ".github/scripts/select-changed-mutation-files.mjs"),
        base,
        api.dir,
        api.include,
        api.exclude,
      ],
      { cwd: root, encoding: "utf8", stdio: "pipe", env: alone() },
    );

    assert.equal(stdout, "src/features/portfolio/portfolio.service.ts");
  });
});
