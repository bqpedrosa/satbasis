import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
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

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-arrange-blocks.mjs",
);
const roots = [];

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

const writeTree = (files) => {
  const root = mkdtempSync(join(tmpdir(), "check-arrange-blocks-"));
  roots.push(root);

  for (const [name, source] of Object.entries(files)) {
    mkdirSync(join(root, dirname(name)), { recursive: true });
    writeFileSync(join(root, name), source);
  }

  return root;
};

const source = (lines, indent = "") =>
  `${lines.map((line) => `${indent}${line}`).join("\n")}\n`;

const run = (root, ...flags) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...flags], {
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

const countOf = (output, pattern) => output.match(pattern)?.length ?? 0;

const STEPS = [
  'await page.getByTestId("alpha").click();',
  'await page.getByTestId("beta").fill("value");',
  'await expect(page.getByTestId("gamma")).toContainText("ready");',
  'await page.getByTestId("delta").click();',
];

const SITES = (block, count) =>
  Array.from(
    { length: count },
    (_, index) =>
      `test("site ${index}", async ({ page }) => {\n${source(block)}${source([
        `await expect(page.getByTestId("done-${index}")).toBeVisible();`,
      ])}});\n`,
  ).join("\n");

const SPEC = (block, count) =>
  `import type { Page } from "@playwright/test";\n\n${SITES(block, count)}`;

const HELPER = (name, steps) =>
  `export const ${name} = async (page: Page) => {\n${source(steps)}\n};\n`;

const WALLET_BLOCK = [
  "await openAddFlow(page);",
  'await chooseIntake(page, "Wallet descriptor");',
  'await page.getByTestId("source-label-input").fill("Budget");',
  'await page.getByTestId("wallet-descriptor-input").fill(ZPUB);',
  'await page.getByTestId("wallet-descriptor-submit").click();',
];

const walletSpec = (count) =>
  [
    "const openAddFlow = async (page: Page) => {",
    '  await page.getByTestId("sources-add").click();',
    '  await expect(page.getByTestId("add-source-dialog")).toBeVisible();',
    "};",
    "",
    "const chooseIntake = async (page: Page, name: string) => {",
    '  await page.getByTestId("add-source-intake").click();',
    '  await page.getByRole("option", { name }).click();',
    "};",
    "",
    ...Array.from(
      { length: count },
      (_, index) =>
        `test("wallet ${index}", async ({ page }) => {\n${source(
          WALLET_BLOCK,
        )}${source([
          `await expect(page.getByTestId("wallet-scan-${index}")).toBeVisible();`,
        ])}});\n`,
    ),
  ].join("\n");

const ADD_WALLET = [
  "export const addWallet = async (",
  "  page: Page,",
  "  {",
  '    label = "Ledger",',
  "    descriptor = ZPUB,",
  "    timeout = 30_000,",
  "  }: { label?: string; descriptor?: string; timeout?: number } = {},",
  "): Promise<void> => {",
  '  await page.getByTestId("sources-add").click();',
  '  await page.getByTestId("add-source-intake").click();',
  '  await page.getByRole("option", { name: "Wallet descriptor" }).click();',
  '  await page.getByTestId("source-label-input").fill(label);',
  '  await page.getByTestId("wallet-descriptor-input").fill(descriptor);',
  '  await page.getByTestId("wallet-descriptor-submit").click();',
  '  await expect(page.getByTestId("wallet-scan-done")).toBeVisible({ timeout });',
  '  await page.getByTestId("wallet-scan-done-button").click();',
  '  await expect(page.getByTestId("add-source-dialog")).toBeHidden();',
  "};",
];

const walletTree = (count) => ({
  "apps/web/playwright/ledger-helpers.ts": source(ADD_WALLET),
  "apps/web/playwright/sources.spec.ts": walletSpec(count),
});

describe("check-arrange-blocks", () => {
  it("refuses a four-line run at its third copy, naming the site and the helper", () => {
    const root = writeTree({
      "apps/web/playwright/setup-helpers.ts": HELPER("arrangeAll", STEPS),
      "apps/web/playwright/a.spec.ts": SPEC(STEPS, 3),
    });
    const result = run(root);

    assert.equal(result.status, 1);
    assert.equal(countOf(result.output, /a\.spec\.ts:\d+/g), 3);
    assert.match(result.output, /arrangeAll at .*setup-helpers\.ts:\d+/);
    assert.match(
      result.output,
      /1 block\(s\) repeat where a helper already performs them/,
    );

    const acrossFiles = writeTree({
      "apps/web/playwright/setup-helpers.ts": HELPER("arrangeAll", STEPS),
      "apps/web/playwright/a.spec.ts": SPEC(STEPS, 2),
      "apps/web/playwright/b.spec.ts": SPEC(STEPS, 1),
    });

    assert.equal(run(acrossFiles).status, 1);
  });

  it("passes two copies and a run of three lines", () => {
    const twoCopies = writeTree({
      "apps/web/playwright/setup-helpers.ts": HELPER("arrangeAll", STEPS),
      "apps/web/playwright/a.spec.ts": SPEC(STEPS, 2),
    });
    const threeLines = writeTree({
      "apps/web/playwright/setup-helpers.ts": HELPER(
        "arrangeSome",
        STEPS.slice(0, 3),
      ),
      "apps/web/playwright/a.spec.ts": SPEC(STEPS.slice(0, 3), 3),
    });

    assert.equal(run(twoCopies).status, 0);
    assert.equal(run(threeLines).status, 0);
  });

  it("passes a four-line run that contributes two steps", () => {
    const block = [
      'const label = "row";',
      "const other = label;",
      'await page.getByTestId("alpha").click();',
      'await page.getByTestId("beta").click();',
    ];
    const root = writeTree({
      "apps/web/playwright/setup-helpers.ts": HELPER(
        "arrangeTwo",
        block.slice(2),
      ),
      "apps/web/playwright/a.spec.ts": SPEC(block, 3),
    });
    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(result.output, /0 helper-backed block/);
  });

  it("refuses run 216's wallet block against addWallet, naming every site", () => {
    const root = writeTree(walletTree(4));
    const result = run(root, "--counts=3");

    assert.equal(result.status, 1);
    assert.equal(countOf(result.output, /sources\.spec\.ts:\d+/g), 4);
    assert.match(result.output, /addWallet at .*ledger-helpers\.ts:\d+/);
    assert.match(result.output, /repeat 5 lines/);
  });

  it("leaves a repeated block no helper performs uncounted", () => {
    const root = writeTree({
      "apps/web/playwright/sources.spec.ts": walletSpec(4),
    });

    assert.equal(run(root).status, 0);
    assert.match(run(root).output, /0 helper-backed block/);
  });

  it("does not judge production source or the path classes `NOT_JUDGED` skips", () => {
    const root = writeTree({
      "apps/web/playwright/setup-helpers.ts": HELPER("arrangeAll", STEPS),
      "apps/web/src/lib/thing.ts": SITES(STEPS, 3),
      "apps/web/src/mocks/a.test.ts": SITES(STEPS, 3),
      "packages/core/src/fixtures/a.test.ts": SITES(STEPS, 3),
      "apps/web/src/components/ui/a.test.tsx": SITES(STEPS, 3),
      "apps/web/src/test/a.test.ts": SITES(STEPS, 3),
    });
    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(result.output, /checked 0 file\(s\)/);
  });

  it("does not read a locator named in a comment as a step", () => {
    const commented = [...STEPS.slice(0, 3), `// ${STEPS[3]}`];
    const root = writeTree({
      "apps/web/src/test/harness.ts": HELPER("arrangeAll", STEPS),
      "apps/web/playwright/a.spec.ts": SPEC(commented, 3),
    });
    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(result.output, /checked 1 file\(s\), 0 helper-backed block/);
  });

  it("walks the directories it is given", () => {
    const root = writeTree({
      "packages/core/src/setup-helpers.ts": HELPER("arrangeAll", STEPS),
      "packages/core/src/a.test.ts": SPEC(STEPS, 3),
    });

    assert.equal(run(root, "packages").status, 1);
    assert.equal(run(root, "apps").status, 0);
  });

  it("is a ceiling: a declared block at its count passes and one copy more fails", () => {
    const root = writeTree(walletTree(3));

    assert.equal(run(root, "--counts=3").status, 0);
    assert.equal(run(root, "--counts=2").status, 1);
  });

  it("keys a block by its lines, so indent, position and a stale count do not decide it", () => {
    const moved = ["const setup = () => {", "", ...STEPS, "};"];
    const indented = `test("indented", async ({ page }) => {\n${source(
      STEPS,
      "  ",
    )}${source(
      ['await expect(page.getByTestId("done-indented")).toBeVisible();'],
      "  ",
    )}}});\n`;
    const root = writeTree({
      "apps/web/playwright/setup-helpers.ts": HELPER("arrangeAll", STEPS),
      "apps/web/playwright/a.spec.ts": SPEC(STEPS, 1),
      "apps/web/playwright/b.spec.ts": SPEC(moved, 1),
      "apps/web/playwright/c.spec.ts": indented,
    });
    const result = run(root, "--counts=2");

    assert.equal(run(root, "--counts=3").status, 0);
    assert.equal(run(root, "--counts=9").status, 0);
    assert.equal(result.status, 1);
    assert.equal(countOf(result.output, /c\.spec\.ts:\d+/g), 1);
  });

  it("does not normalise a literal argument away", () => {
    const variant = (descriptor) => [
      'await page.getByTestId("account-input").click();',
      'await page.getByTestId("account-label").fill("Ledger");',
      `await page.getByTestId("account-key").fill(${descriptor});`,
      'await page.getByTestId("account-submit").click();',
    ];
    const root = writeTree({
      "apps/web/playwright/setup-helpers.ts": HELPER("openAccount", [
        'await page.getByTestId("account-input").click();',
        'await page.getByTestId("account-label").fill("label");',
        'await page.getByTestId("account-key").fill("descriptor");',
        'await page.getByTestId("account-submit").click();',
      ]),
      "apps/web/playwright/a.spec.ts": SPEC(variant("ZPUB"), 3),
      "apps/web/playwright/b.spec.ts": SPEC(variant("XPUB"), 3),
    });
    const result = run(root, "--counts=2");

    assert.equal(result.status, 1);
    assert.equal(countOf(result.output, /repeat 4 lines/g), 2);
  });

  it("decides in a tree that is no git checkout", () => {
    const root = writeTree(walletTree(4));

    assert.equal(existsSync(join(root, ".git")), false);
    assert.equal(run(root, "--counts=2").status, 1);
  });

  it("names the files read and each block's copies on a passing run", () => {
    const root = writeTree({
      "apps/web/playwright/setup-helpers.ts": HELPER("arrangeAll", STEPS),
      "apps/web/playwright/a.spec.ts": SPEC(STEPS, 3),
    });
    const result = run(root, "--counts=3");

    assert.equal(result.status, 0);
    assert.match(result.output, /checked \d+ file\(s\)/);
    assert.match(result.output, /1 helper-backed block/);
    assert.match(result.output, /3\/3 copies\/declared/);
  });

  it("states the path classes NOT_JUDGED skips in one home only", () => {
    const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
    const classes = ["mocks/", "fixtures/", "components/ui/", "src/test/"];
    const enumerates = (text) =>
      classes.every((pathClass) => text.includes(pathClass));
    const readRepo = (name) => readFileSync(join(repo, name), "utf8");
    const excerpt = (text, start, end, label) => {
      const from = text.indexOf(start);
      assert.notEqual(from, -1, label);
      const to = text.indexOf(end, from);
      assert.notEqual(to, -1, label);
      return text.slice(from, to);
    };
    const lineWith = (text, marker, label) => {
      const line = text.split("\n").find((row) => row.includes(marker));
      assert.notEqual(line, undefined, label);
      return line;
    };

    const contributing = readRepo("CONTRIBUTING.md");
    const home = excerpt(
      contributing,
      "A test file's repetition",
      "A run contributing",
      "section 4.11 check-arrange-blocks sentence",
    );
    assert.equal(enumerates(home), true);
    assert.equal(home.includes("NOT_JUDGED"), true);

    const helpers = lineWith(contributing, "**Helpers.**", "8.4 Helpers");
    assert.equal(enumerates(helpers), false);
    assert.equal(helpers.includes("§4.11"), true);

    const lintParagraph = lineWith(
      contributing,
      "`check-arrange-blocks.mjs` mechanically enforces",
      "9.1 check-arrange-blocks paragraph",
    );
    assert.equal(enumerates(lintParagraph), false);
    assert.equal(lintParagraph.includes("§4.11"), true);

    const strategyRow = lineWith(
      readRepo("docs/agents/test-strategy.md"),
      "| `pnpm check:arrange-blocks`",
      "test-strategy check-arrange-blocks row",
    );
    assert.equal(enumerates(strategyRow), false);
    assert.equal(strategyRow.includes("§4.11"), true);

    const headerScope = excerpt(
      readRepo("scripts/check-arrange-blocks.mjs"),
      "Scope:",
      "*/",
      "script header scope",
    );
    assert.equal(enumerates(headerScope), false);
    assert.equal(headerScope.includes("NOT_JUDGED"), true);
    assert.equal(headerScope.includes("§4.11"), true);

    const titles = [
      ...readRepo("scripts/check-arrange-blocks.test.mjs").matchAll(
        /^\s*(?:it|describe)\("([^"]+)"/gm,
      ),
    ].map((match) => match[1]);
    assert.notEqual(titles.length, 0);
    for (const title of titles) {
      assert.equal(enumerates(title), false, title);
    }
  });
});
