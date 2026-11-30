import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-test-assertions.mjs",
);

const roots = [];

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

const writeFiles = (files) => {
  const root = mkdtempSync(join(tmpdir(), "check-test-assertions-"));

  roots.push(root);

  for (const [name, source] of Object.entries(files)) {
    mkdirSync(join(root, dirname(name)), { recursive: true });
    writeFileSync(join(root, name), source);
  }

  return root;
};

const write = (name, source) => writeFiles({ [name]: source });

// An entry's source is one file's text, or a root's files by path when the
// shape needs a `playwright.config.ts` beside its spec.
const rootOf = (source) =>
  typeof source === "string"
    ? write("src/subject.test.ts", source)
    : writeFiles(source);

const run = (root) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, root], {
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

// A file around one case, so each entry below is the shape and nothing else.
const inside = (...lines) =>
  [
    'import { describe, expect, it } from "vitest";',
    "",
    'describe("subject", () => {',
    ...lines.map((line) => `  ${line}`),
    "});",
    "",
  ].join("\n");

// A Playwright spec around the lines given, so a shape that turns on a browser
// timeout is written where that timeout applies.
const spec = (...lines) =>
  ['import { expect, test } from "@playwright/test";', "", ...lines, ""].join(
    "\n",
  );

// A `defineConfig` call around the top-level properties given.
const config = (properties) =>
  [
    'import { defineConfig } from "@playwright/test";',
    "",
    "export default defineConfig({",
    ...properties.map((property) => `  ${property}`),
    "});",
    "",
  ].join("\n");

const deeperAnswer = (timeout) =>
  spec(
    'test("waits for the deeper answer", async ({ page }) => {',
    '  await page.goto("/sources");',
    '  await expect(page.getByTestId("wallet-deeper-answer")).toBeVisible({',
    `    timeout: ${timeout},`,
    "  });",
    "});",
  );

// A change here changes the rule, so it needs a reason in the pull request.
const FLAGGED = [
  [
    "an expectation that is its own subject",
    inside(
      'it("keeps the status", () => {',
      "  expect(source.status).toBe(source.status);",
      "});",
    ),
    /re-uses its own subject/,
  ],
  [
    "run 244's judgement 2, a conditional whose branch is the subject",
    inside(
      'it("offers the candidate", () => {',
      "  expect(event.pairingStatus).toBe(",
      '    event.id.endsWith("_15") ? "pending" : event.pairingStatus,',
      "  );",
      "});",
    ),
    /re-uses its own subject/,
  ],
  [
    "run 244's judgement 4, a shape check as the whole case",
    inside(
      'it("exposes a refresher", () => {',
      '  expect(result.current).toBeTypeOf("function");',
      "});",
    ),
    /every assertion in this case is a shape check/,
  ],
  [
    "a case that observes absence twice and nothing else",
    inside(
      'it("does nothing for a source that no longer exists", async () => {',
      "  await expect(recordDelivery(missing, 1)).resolves.toBeUndefined();",
      "  expect(await db.sources.get(missing)).toBeUndefined();",
      "});",
    ),
    /every assertion in this case is a shape check/,
  ],
  [
    "a case that asserts nothing",
    inside(
      'it("toggles the sidebar on click", () => {',
      "  renderTrigger();",
      '  fireEvent.click(screen.getByRole("button"));',
      "});",
    ),
    /the case asserts nothing/,
  ],
  [
    "a case whose only call is a method named like a matcher",
    inside(
      'it("maps the row", () => {',
      "  const row = toRow(event);",
      "  row.toJSON();",
      "});",
    ),
    /the case asserts nothing/,
  ],
  [
    "#232's judgement finding, a const its conditional type annotation pins",
    inside(
      'it("returns a value with no event identity, so it cannot be written as one", () => {',
      "  const notAnEvent: [Extract<ResolvedBasis, LedgerEvent>] extends [never]",
      "    ? true",
      "    : never = true;",
      "",
      "  expect(result.lots).toEqual([]);",
      "  expect(notAnEvent).toBe(true);",
      "});",
    ),
    /literal its binding fixes/,
  ],
  [
    "a literal actual compared with the same literal",
    inside(
      'it("counts the rows", () => {',
      "  expect(rows).toHaveLength(2);",
      "  expect(true).toBe(true);",
      "});",
    ),
    /literal its binding fixes/,
  ],
  [
    "a const string asserted against the literal that fixes it",
    inside(
      'it("names the status", () => {',
      '  const status = "active";',
      '  expect(status).toEqual("active");',
      "});",
    ),
    /literal its binding fixes/,
  ],
  [
    "an assertion ceiling equal to the effective test timeout",
    {
      "playwright/subject.spec.ts": deeperAnswer("30_000"),
    },
    /30000 ms ceiling is at or above the test's 30000 ms timeout/,
  ],
  [
    "a spec whose only config timeout is the web server's",
    {
      "playwright.config.ts": config([
        'testDir: "./playwright",',
        "webServer: {",
        '  command: "pnpm start",',
        '  url: "http://localhost:3000",',
        "  timeout: 180_000,",
        "},",
      ]),
      "playwright/subject.spec.ts": deeperAnswer("30_000"),
    },
    /30000 ms ceiling is at or above the test's 30000 ms timeout/,
  ],
  [
    "a case whose only claim after a navigation is an absence",
    {
      "playwright/subject.spec.ts": spec(
        'test("removes the row", async ({ page }) => {',
        '  await page.goto("/activity");',
        '  await expect(page.getByTestId("activity-row")).toHaveCount(0);',
        "});",
      ),
    },
    /"removes the row" claims only toHaveCount/,
  ],
  [
    "a case that settles on the boot state and then claims only an absence",
    {
      "playwright/subject.spec.ts": spec(
        'test("removes the row", async ({ page }) => {',
        '  await gotoSettled(page, "/activity");',
        '  await expect(page.getByTestId("activity-row")).toHaveCount(0);',
        "});",
      ),
    },
    /"removes the row" claims only toHaveCount/,
  ],
  [
    "a case whose only claim after a navigation is a hidden element",
    {
      "playwright/subject.spec.ts": spec(
        'test("hides the loading state", async ({ page }) => {',
        '  await page.goto("/activity");',
        '  await expect(page.getByTestId("activity-loading")).not.toBeVisible();',
        "});",
      ),
    },
    /"hides the loading state" claims only not\.toBeVisible/,
  ],
  [
    "a filtered absence as the only claim after a navigation",
    {
      "playwright/subject.spec.ts": spec(
        'test("removes the deleted row", async ({ page }) => {',
        '  await page.goto("/activity");',
        "  await expect(",
        '    page.getByTestId("activity-row").filter({ hasText: "Only row" }),',
        "  ).toHaveCount(0);",
        "});",
      ),
    },
    /"removes the deleted row" claims only toHaveCount/,
  ],
  [
    "a polled count of zero as the only claim after a navigation",
    {
      "playwright/subject.spec.ts": spec(
        'test("removes the deleted row", async ({ page }) => {',
        '  await page.goto("/activity");',
        '  await expect.poll(() => page.getByTestId("activity-row")).toHaveCount(0);',
        "});",
      ),
    },
    /"removes the deleted row" claims only toHaveCount/,
  ],
  [
    "a polled hidden element as the only claim after a navigation",
    {
      "playwright/subject.spec.ts": spec(
        'test("hides the loading state", async ({ page }) => {',
        '  await page.goto("/activity");',
        '  await expect.poll(() => page.getByTestId("activity-loading")).not.toBeVisible();',
        "});",
      ),
    },
    /"hides the loading state" claims only not\.toBeVisible/,
  ],
];

const ACCEPTED = [
  [
    "a subject that is part of the expectation",
    inside(
      'it("ignores x-forwarded-for at zero hops", async () => {',
      "  const ids = await recordedIds(0, peers);",
      "  expect(ids).toEqual([ids[0], ids[0], ids[0]]);",
      "});",
    ),
  ],
  [
    "a recomputed call, which is a determinism claim",
    inside(
      'it("is deterministic for the same namespace and external id", () => {',
      '  expect(makeLedgerEventId(NAMESPACE, "abc")).toBe(',
      '    makeLedgerEventId(NAMESPACE, "abc"),',
      "  );",
      "});",
    ),
  ],
  [
    "a negated self-comparison, which the suite already fails",
    inside(
      'it("differs", () => {',
      "  expect(source.status).not.toBe(source.status);",
      "});",
    ),
  ],
  [
    "a premise beside the claim it protects",
    inside(
      'it("makes no portfolio request", async () => {',
      "  const { result } = renderPortfolio();",
      "",
      "  await waitFor(() => {",
      "    expect(result.current.data).toBeDefined();",
      "  });",
      "",
      "  expect(requests).toEqual([]);",
      "});",
    ),
  ],
  [
    "a single absence-shaped expectation with a concrete matcher",
    inside(
      'it("writes nothing", async () => {',
      "  expect(await sources()).toEqual([]);",
      "});",
    ),
  ],
  [
    "a case that hands its claim to a helper named for asserting",
    inside(
      'it("refuses an unknown cursor", async () => {',
      "  await assertRefusal(ledgerRequest(), 400);",
      "});",
    ),
  ],
  [
    "a case that does not run",
    inside(
      'it.skip("counts a legacy-labelled row", () => {',
      "  render();",
      "});",
      'it.todo("reports the withdrawal");',
    ),
  ],
  [
    "a describe, which is not a case",
    inside(
      'describe("nested", () => {',
      '  it("adds", () => {',
      "    expect(sum(1, 2)).toBe(3);",
      "  });",
      "});",
    ),
  ],
  [
    "an each row whose body asserts",
    inside(
      'it.each([1, 2])("is below %i", (n) => {',
      "  expect(n).toBeLessThan(3);",
      "});",
    ),
  ],
  [
    "a soft assertion, and a polled one",
    inside(
      'it("reports a refusal", async () => {',
      '  await expect.soft(load()).rejects.toThrow("refusal");',
      "  await expect.poll(() => requests.length).toBe(1);",
      "});",
    ),
  ],
  [
    "a commented-out instance of every rejected shape",
    inside(
      'it("says what it means", () => {',
      "  // expect(source.status).toBe(source.status);",
      '  // expect(result.current).toBeTypeOf("function");',
      "  // const isOpen = true;",
      "  // expect(isOpen).toBe(true);",
      '  expect(source.status).toBe("active");',
      "});",
    ),
  ],
  [
    "a let initialised to the asserted literal and reassigned by a listener",
    inside(
      'it("does not download an invalid backup", async () => {',
      "  let downloads = 0;",
      '  page.on("download", () => {',
      "    downloads += 1;",
      "  });",
      '  await page.getByTestId("backup-restore-submit").click();',
      "  expect(downloads).toBe(0);",
      "});",
    ),
  ],
  [
    "a const literal on the expectation's subject side",
    inside(
      'it("reports the active source", () => {',
      '  const status = "active";',
      "  expect(source.status).toBe(status);",
      "});",
    ),
  ],
  [
    "a const bound through a call whose argument is the literal",
    inside(
      'it("parses the flag", () => {',
      "  const isOpen = Boolean(true);",
      "  expect(isOpen).toBe(true);",
      "});",
    ),
  ],
  [
    "a property path into a const literal object",
    inside(
      'it("starts open", () => {',
      "  const state = { isOpen: true };",
      "  expect(state.isOpen).toBe(true);",
      "});",
    ),
  ],
  [
    "a negated literal, which the suite already fails",
    inside(
      'it("differs", () => {',
      "  const isOpen = true;",
      "  expect(isOpen).not.toBe(true);",
      "});",
    ),
  ],
  [
    "a name a parameter binds again",
    inside(
      'it("reports the flag the caller passes", () => {',
      "  const flag = false;",
      "  const check = ({ flag }: { flag: boolean }) => {",
      "    expect(flag).toBe(false);",
      "  };",
      "  check({ flag: true });",
      "});",
    ),
  ],
  [
    "a name a plain parameter binds again",
    inside(
      'it("reports the flag the caller passes", () => {',
      "  const flag = false;",
      "  const check = (flag: boolean) => {",
      "    expect(flag).toBe(false);",
      "  };",
      "  check(true);",
      "});",
    ),
  ],
  [
    "a name a function parameter binds again",
    inside(
      'it("reports the flag a nested function binds", () => {',
      "  const flag = false;",
      "  function check(flag: boolean) {",
      "    expect(flag).toBe(false);",
      "  }",
      "  check(true);",
      "});",
    ),
  ],
  [
    "a name a method parameter binds again",
    inside(
      'it("reports the flag a method binds", () => {',
      "  const flag = false;",
      "  const check = {",
      "    run(flag: boolean) {",
      "      expect(flag).toBe(false);",
      "    },",
      "  };",
      "  check.run(true);",
      "});",
    ),
  ],
  [
    "a name a catch clause binds again",
    inside(
      'it("reports the flag a catch clause binds", () => {',
      "  const flag = false;",
      "  try {",
      "    run();",
      "  } catch (flag) {",
      "    expect(flag).toBe(false);",
      "  }",
      "});",
    ),
  ],
  [
    "a name a destructuring pattern binds again",
    inside(
      'it("reads the flag a nested scope binds", () => {',
      "  const flag = false;",
      "",
      "  {",
      "    const { flag } = row;",
      "    expect(flag).toBe(false);",
      "  }",
      "});",
    ),
  ],
  [
    "an assertion ceiling below the effective test timeout",
    {
      "playwright/subject.spec.ts": deeperAnswer("29_999"),
    },
  ],
  [
    "an assertion ceiling below the config's own test timeout",
    {
      "playwright.config.ts": config([
        'testDir: "./playwright",',
        "timeout: 60_000,",
      ]),
      "playwright/subject.spec.ts": deeperAnswer("30_000"),
    },
  ],
  [
    "a case that raises its own test budget above the assertion's ceiling",
    {
      "playwright/subject.spec.ts": spec(
        'test("marks a pending transfer unpaired", async ({ page }) => {',
        "  test.setTimeout(60_000);",
        "",
        '  await page.goto("/sources");',
        '  await expect(page.getByTestId("wallet-deeper-answer")).toBeVisible({',
        "    timeout: 30_000,",
        "  });",
        "});",
      ),
    },
  ],
  [
    "a config whose timeout is not a numeric literal",
    {
      "playwright.config.ts": config([
        'testDir: "./playwright",',
        "timeout: process.env.PLAYWRIGHT_TIMEOUT,",
      ]),
      "playwright/subject.spec.ts": deeperAnswer("5_000"),
    },
  ],
  [
    "an assertion ceiling in a unit test, whose timeout is not Playwright's",
    inside(
      'it("waits for the row", async () => {',
      "  await expect(readRow()).toBeVisible({ timeout: 60_000 });",
      "});",
    ),
  ],
  [
    "the settled state named after a navigation",
    {
      "playwright/subject.spec.ts": spec(
        'test("removes the row", async ({ page }) => {',
        '  await page.goto("/activity");',
        '  await expect(page.getByTestId("activity-empty")).toBeVisible();',
        '  await expect(page.getByTestId("activity-loading")).toHaveCount(0);',
        '  await expect(page.getByTestId("activity-row")).toHaveCount(0);',
        "});",
      ),
    },
  ],
  [
    "a positive count after a navigation",
    {
      "playwright/subject.spec.ts": spec(
        'test("keeps the row", async ({ page }) => {',
        '  await page.goto("/activity");',
        '  await expect(page.getByTestId("activity-row")).toHaveCount(1);',
        "});",
      ),
    },
  ],
  [
    "an action after a navigation, which waits for the document to be actionable",
    {
      "playwright/subject.spec.ts": spec(
        'test("removes the row", async ({ page }) => {',
        '  await page.goto("/activity");',
        '  await page.getByTestId("activity-delete-open").click();',
        '  await expect(page.getByTestId("activity-row")).toHaveCount(0);',
        "});",
      ),
    },
  ],
  [
    "a navigation a helper the check does not read issues, and then only an absence",
    {
      "playwright/subject.spec.ts": spec(
        'test("removes the row", async ({ page }) => {',
        "  await openLedger(page);",
        '  await expect(page.getByTestId("activity-row")).toHaveCount(0);',
        "});",
      ),
    },
  ],
];

describe("check-test-assertions", () => {
  for (const [name, source, message] of FLAGGED) {
    it(`rejects ${name}`, () => {
      const result = run(rootOf(source));

      assert.equal(
        result.status,
        1,
        `expected a non-zero exit, got:\n${result.output}`,
      );
      assert.match(result.output, message);
    });
  }

  for (const [name, source] of ACCEPTED) {
    it(`accepts ${name}`, () => {
      const result = run(rootOf(source));

      assert.equal(
        result.status,
        0,
        `expected a clean run, got:\n${result.output}`,
      );
    });
  }

  it("reads a spec as well as a test", () => {
    const result = run(
      write(
        "playwright/subject.spec.ts",
        'test("asserts nothing", async () => {\n  await page.goto("/");\n});\n',
      ),
    );

    assert.equal(result.status, 1);
    assert.match(result.output, /playwright\/subject\.spec\.ts:1/);
  });

  it("leaves a source module alone, whatever it writes", () => {
    const source =
      "export const isOpen = (event) => event.status === event.status;\n";

    assert.equal(run(write("src/subject.ts", source)).status, 0);
  });
});
