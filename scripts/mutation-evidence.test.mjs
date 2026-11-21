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
  declaresBehaviour,
  missingFromReport,
  recordedFiles,
  selectChanged,
  staleEvidence,
  uncoveredFiles,
  uncoveredMutants,
} from "./lib/mutation-evidence.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "mutation-evidence.mjs");
const PACKAGES = JSON.parse(
  readFileSync(join(HERE, "lib/mutation-packages.json"), "utf8"),
);

const SOURCE = "packages/core/src/wallet/thing.ts";
const TYPE_ONLY = "packages/core/src/wallet/types.ts";
const REPORT = "packages/core/reports/mutation/pull-request.json";

const TYPE_ONLY_SOURCES = [
  [
    "a type-only import and export",
    'import type { Address } from "../contract";\n\nexport type Thing = { address: Address };\n',
  ],
  [
    "an interface",
    "interface Thing {\n  a: string;\n}\n\nexport interface Other {\n  b: number;\n}\n",
  ],
  [
    "an ambient declaration",
    'declare const thing: string;\ndeclare module "thing" {\n  const other: string;\n}\n',
  ],
  ["a side-effect import", 'import "client-only";\n'],
  ["a re-export", 'export { cn } from "cn";\nexport * from "./other";\n'],
  [
    "a type alias carrying a function shape",
    "type Handler = (event: string) => { handled: boolean };\n",
  ],
  ["a comment-only file", "// nothing here\n/* nor here */\n"],
  ["an empty file", ""],
  [
    "a comment that reads like code",
    "// const a = 1;\n/* let b = 2; */\nexport type Thing = string;\n",
  ],
];

const BEHAVIOUR_SOURCES = [
  ["an exported const", "export const a = 1;\n"],
  ["a function", "export const run = () => 1;\n"],
  ["a function declaration", "function run() {\n  return 1;\n}\n"],
  ["a class", "class Thing {}\n"],
  ["a default export", "export default 1;\n"],
  ["an enum", "enum Thing {\n  A,\n}\n"],
  [
    "a type beside a const",
    'type Thing = string;\nconst thing: Thing = "a";\n',
  ],
  ["statements without their semicolons", "type A = 1\nexport const b = 2\n"],
  ["an unbalanced bracket", "export type A = {;\n"],
];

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

describe("declaresBehaviour", () => {
  for (const [title, source] of TYPE_ONLY_SOURCES) {
    it(`reads ${title} as declaring no behaviour`, () => {
      assert.equal(declaresBehaviour(source), false);
    });
  }

  for (const [title, source] of BEHAVIOUR_SOURCES) {
    it(`reads ${title} as behaviour`, () => {
      assert.equal(declaresBehaviour(source), true);
    });
  }
});

describe("selectChanged", () => {
  const behaviour = () => "export const a = 1;\n";

  it("selects a changed source the package mutates and strips its directory", () => {
    const selected = selectChanged(PACKAGES, [SOURCE], behaviour);

    assert.equal(selected.length, 1);
    assert.equal(selected[0].dir, "packages/core");
    assert.deepEqual(selected[0].files, ["src/wallet/thing.ts"]);
    assert.deepEqual(selected[0].typeOnly, []);
  });

  it("leaves tests, barrels, declarations and excluded paths alone", () => {
    const selected = selectChanged(
      PACKAGES,
      [
        "packages/core/src/wallet/thing.test.ts",
        "packages/core/src/wallet/index.ts",
        "packages/core/src/contract/address.ts",
        "packages/core/src/fixtures/wallet.ts",
        "apps/web/src/components/thing.tsx",
        "apps/api/src/lib/env.ts",
      ],
      behaviour,
    );

    assert.deepEqual(selected, []);
  });

  it("selects a web route's own logic and leaves its components alone", () => {
    const selected = selectChanged(
      PACKAGES,
      [
        "apps/web/src/app/(app)/activity/_lib/activity.ts",
        "apps/web/src/app/(app)/_lib/use-backup-warnings.ts",
        "apps/web/src/app/(app)/activity/_components/ledger-table.tsx",
        "apps/web/src/app/(app)/_components/range-ticks.ts",
        "apps/web/src/app/(app)/activity/page.tsx",
        "apps/web/src/app/layout.tsx",
      ],
      behaviour,
    );

    assert.equal(selected.length, 1);
    assert.equal(selected[0].slug, "web");
    assert.deepEqual(selected[0].files, [
      "src/app/(app)/activity/_lib/activity.ts",
      "src/app/(app)/_lib/use-backup-warnings.ts",
    ]);
  });

  it("leaves a type-only module unselected at a path no config names", () => {
    const selected = selectChanged(PACKAGES, [TYPE_ONLY], (path) =>
      path === TYPE_ONLY ? "export type Thing = string;\n" : null,
    );

    assert.deepEqual(selected, []);
  });

  it("keeps a module that declares a type and one executable statement", () => {
    const selected = selectChanged(
      PACKAGES,
      [SOURCE],
      () => 'type Thing = string;\nexport const thing: Thing = "a";\n',
    );

    assert.deepEqual(selected[0].files, ["src/wallet/thing.ts"]);
    assert.deepEqual(selected[0].typeOnly, []);
  });

  it("drops a type-only module beside a module with behaviour", () => {
    const sources = {
      [SOURCE]: "export const a = 1;\n",
      [TYPE_ONLY]: "export type Thing = string;\n",
    };
    const selected = selectChanged(
      PACKAGES,
      [SOURCE, TYPE_ONLY],
      (path) => sources[path] ?? null,
    );

    assert.deepEqual(selected[0].files, ["src/wallet/thing.ts"]);
    assert.deepEqual(selected[0].typeOnly, ["src/wallet/types.ts"]);
  });

  it("keeps a module whose source the reader cannot supply", () => {
    const selected = selectChanged(PACKAGES, [SOURCE], () => null);

    assert.deepEqual(selected[0].files, ["src/wallet/thing.ts"]);
    assert.deepEqual(selected[0].typeOnly, []);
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

  it("records every reported file except the change's type-only modules", () => {
    const recorded = recordedFiles(
      {
        files: {
          "src/wallet/thing.ts": { mutants: [] },
          "src/wallet/types.ts": { mutants: [] },
        },
      },
      { files: ["src/wallet/thing.ts"], typeOnly: ["src/wallet/types.ts"] },
    );

    assert.deepEqual(recorded, ["src/wallet/thing.ts"]);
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

  it("passes a change whose sources declare only types, with no report at all", () => {
    const { root, base } = repository(
      { [TYPE_ONLY]: "export type Thing = { a: string };\n" },
      { [TYPE_ONLY]: "export type Thing = { a: string; b: number };\n" },
    );

    const result = run(root, [base]);

    assert.equal(result.code, 0);
    assert.match(result.stdout, /no changed sources to cover/);
    assert.doesNotMatch(result.stderr, /types\.ts/);
  });

  it("passes a change whose sources declare only types beside a report already there", () => {
    const { root, base, write } = repository(
      { [TYPE_ONLY]: "export type Thing = { a: string };\n" },
      { [TYPE_ONLY]: "export type Thing = { a: string; b: number };\n" },
    );
    write(
      REPORT,
      JSON.stringify({
        files: {
          "src/wallet/types.ts": { source: "export type Thing = 1;\n" },
        },
      }),
    );

    const result = run(root, [base]);

    assert.equal(result.code, 0);
    assert.match(result.stdout, /no changed sources to cover/);
    assert.doesNotMatch(result.stderr, /types\.ts/);
  });

  it("asks a type-only module for no evidence beside a module with behaviour", () => {
    const source = "export const a = 2;\n";
    const { root, base, write } = repository(
      {
        [SOURCE]: "export const a = 1;\n",
        [TYPE_ONLY]: "export type Thing = { a: string };\n",
      },
      {
        [SOURCE]: source,
        [TYPE_ONLY]: "export type Thing = { a: string; b: number };\n",
      },
    );
    write(REPORT, JSON.stringify(reportFor(source)));

    const result = run(root, [base]);

    assert.equal(result.code, 0);
    assert.match(
      result.stdout,
      /current for 1 changed source file\(s\) \(packages\/core\/src\/wallet\/thing\.ts\)/,
    );
    assert.doesNotMatch(result.stdout, /types\.ts/);
  });

  it("fails a changed file the report omits while its mutants exist", () => {
    const source = "export const a = 2;\n";
    const other = "packages/core/src/wallet/other.ts";
    const { root, base, write } = repository(
      { [SOURCE]: "export const a = 1;\n", [other]: "export const b = 1;\n" },
      { [SOURCE]: source, [other]: "export const b = 2;\n" },
    );
    write(REPORT, JSON.stringify(reportFor(source)));

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.match(
      result.stderr,
      /src\/wallet\/other\.ts changed and no test was run against a mutant/,
    );
  });

  it("fails a report written from another tree even beside a type-only module", () => {
    const { root, base, write } = repository(
      { [SOURCE]: "export const a = 1;\n" },
      {
        [SOURCE]: "export const a = 2;\n",
        [TYPE_ONLY]: "export type Thing = string;\n",
      },
    );
    write(REPORT, JSON.stringify(reportFor("export const a = 1;\n")));

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.match(result.stderr, /src\/wallet\/thing\.ts is not the source/);
    assert.doesNotMatch(result.stderr, /types\.ts/);
  });

  it("fails a NoCoverage mutant in a module that declares a type beside a const", () => {
    const source = 'type Thing = string;\nexport const thing: Thing = "a";\n';
    const { root, base, write } = repository(
      { [SOURCE]: "export const a = 1;\n" },
      { [SOURCE]: source },
    );
    write(
      REPORT,
      JSON.stringify(
        reportFor(source, [
          { status: "NoCoverage", location: { start: { line: 2 } } },
        ]),
      ),
    );

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.match(
      result.stderr,
      /src\/wallet\/thing\.ts:2 is changed code no test executes/,
    );
  });

  it("fails every file a report written from another tree records", () => {
    const other = "packages/core/src/wallet/other.ts";
    const { root, base, write } = repository(
      { [SOURCE]: "export const a = 1;\n", [other]: "export const b = 1;\n" },
      { [SOURCE]: "export const a = 2;\n" },
    );
    write(
      REPORT,
      JSON.stringify({
        files: {
          "src/wallet/thing.ts": { source: "export const a = 1;\n" },
          "src/wallet/other.ts": { source: "export const b = 0;\n" },
        },
      }),
    );

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.match(result.stderr, /src\/wallet\/thing\.ts is not the source/);
    assert.match(result.stderr, /src\/wallet\/other\.ts is not the source/);
  });

  it("judges a report entry whatever the module now declares", () => {
    const source = "export const a = 2;\n";
    const { root, base, write } = repository(
      { [SOURCE]: "export const a = 1;\n" },
      { [SOURCE]: source, [TYPE_ONLY]: "export type Thing = string;\n" },
    );
    write(
      REPORT,
      JSON.stringify({
        files: {
          "src/wallet/thing.ts": { source, mutants: [] },
          "src/wallet/types.ts": {
            source: "export const t = 1;\n",
            mutants: [
              { status: "NoCoverage", location: { start: { line: 3 } } },
            ],
          },
        },
      }),
    );

    const result = run(root, [base]);

    assert.equal(result.code, 1);
    assert.match(
      result.stderr,
      /src\/wallet\/types\.ts:3 is changed code no test executes/,
    );
  });
});
