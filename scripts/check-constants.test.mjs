import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-constants.mjs",
);

const roots = [];

const writeCases = (cases) => {
  const root = mkdtempSync(join(tmpdir(), "check-constants-"));

  roots.push(root);
  cases.forEach(([source], index) => {
    writeFileSync(join(root, `case-${index}.ts`), source);
  });

  return root;
};

const run = (root) => {
  try {
    execFileSync(process.execPath, [SCRIPT, root], { stdio: "pipe" });

    return { status: 0, output: "" };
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

// A change here changes the rule, so it needs a reason in the pull request.
const FLAGGED = [
  ['const array = ["a"];', "array"],
  ["const frozen = { a: 1 } as const;", "frozen"],
  ["const freeze = Object.freeze({ a: 1 });", "freeze"],
  ["const freezeAsConst = Object.freeze({ a: 1 } as const);", "freezeAsConst"],
  ["const number = 1;", "number"],
  ['const string = "a";', "string"],
  ["const primitive = true;", "primitive"],
  ["const typed: number[] = [1, 2];", "typed"],
  ["const wrapped =\n  [1, 2];", "wrapped"],
];

const ACCEPTED = [
  ["const SCREAMING = [1, 2];", "SCREAMING"],
  ["const repo: Record<string, number> = { a: 1 };", "repo"],
  ["const schema = z.object({ a: z.string() });", "schema"],
  ["const client = createClient();", "client"],
  ["const factory = () => 1;", "factory"],
  ['const metadata = { title: "x" };', "metadata"],
  ["const computed = Array.from({ length: 2 });", "computed"],
  ["const rows = [...events].map(toRow);", "rows"],
  ["const frozen = Object.freeze(buildConfig());", "frozen"],
  ["const accumulator = [];\naccumulator.push(1);", "accumulator"],
  ['const label = "a" + suffix;', "label"],
  ["const ready = true && flags.ready;", "ready"],
  // biome-ignore lint/suspicious/noTemplateCurlyInString: the literal is the input the checker must not flag.
  ["const template = `a${b}`;", "template"],
  [
    "const handler: Array<(req: Request) => Response> = [];",
    "function-type annotation",
  ],
  ["const multiline: {\n  a: string;\n} = { a: 1 };", "multi-line annotation"],
];

describe("check-constants", () => {
  it("flags every static literal that is not SCREAMING_SNAKE_CASE", () => {
    const { status, output } = run(writeCases(FLAGGED));

    assert.equal(status, 1, "expected a non-zero exit");
    for (const [, name] of FLAGGED) {
      assert.match(
        output,
        new RegExp(`\\b${name}\\b`),
        `expected ${name} to be flagged`,
      );
    }
  });

  it("accepts every shape §4.4 leaves alone", () => {
    const { status, output } = run(writeCases(ACCEPTED));

    assert.equal(status, 0, `expected a clean run, got:\n${output}`);
  });
});
