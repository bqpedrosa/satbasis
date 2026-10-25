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

const write = (name, source) => {
  const root = mkdtempSync(join(tmpdir(), "check-test-assertions-"));

  roots.push(root);
  mkdirSync(join(root, dirname(name)), { recursive: true });
  writeFileSync(join(root, name), source);

  return root;
};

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
      '  expect(source.status).toBe("active");',
      "});",
    ),
  ],
];

describe("check-test-assertions", () => {
  for (const [name, source, message] of FLAGGED) {
    it(`rejects ${name}`, () => {
      const result = run(write("src/subject.test.ts", source));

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
      const result = run(write("src/subject.test.ts", source));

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
