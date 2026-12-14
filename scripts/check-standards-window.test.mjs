import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  handSections,
  parseStandardsConfig,
  standardsWindow,
} from "./check-standards-window.mjs";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-standards-window.mjs",
);

const roots = [];

const rootFor = ({ config, documents }) => {
  const root = mkdtempSync(join(tmpdir(), "check-standards-window-"));

  roots.push(root);

  if (config !== undefined) {
    writeFileSync(join(root, "factory.toml"), config);
  }

  for (const [path, content] of Object.entries(documents ?? {})) {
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

const standards = (body) => `[standards]\n${body}\n`;

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("parseStandardsConfig", () => {
  it("reads an inline documents array and the lines beside it (#586)", () => {
    const config = parseStandardsConfig(
      standards('documents = ["CONTRIBUTING.md"]\nlines = 640'),
    );

    assert.deepEqual(config, { documents: ["CONTRIBUTING.md"], lines: 640 });
  });

  it("reads a documents array written over several lines, with its comments (#586)", () => {
    const config = parseStandardsConfig(
      standards(
        [
          "documents = [",
          '  # "docs/gone.md",',
          '  "CONTRIBUTING.md", # the standard',
          '  "docs/design/adr/README.md",',
          "]",
        ].join("\n"),
      ),
    );

    assert.deepEqual(config.documents, [
      "CONTRIBUTING.md",
      "docs/design/adr/README.md",
    ]);
  });

  it("defaults the window to 500 lines when the table states none (#586)", () => {
    const config = parseStandardsConfig(
      standards('documents = ["CONTRIBUTING.md"]'),
    );

    assert.equal(config.lines, 500);
  });

  it("reads only the [standards] table when another table declares documents (#586)", () => {
    const config = parseStandardsConfig(
      [
        "[review]",
        'documents = ["nope.md"]',
        "[standards]",
        'documents = ["CONTRIBUTING.md"]',
        "lines = 12",
        "[policy]",
        "autoApprove = true",
        "",
      ].join("\n"),
    );

    assert.deepEqual(config, { documents: ["CONTRIBUTING.md"], lines: 12 });
  });

  it("fails closed when there is no [standards] table (#586)", () => {
    const config = parseStandardsConfig("[policy]\nautoApprove = true\n");

    assert.match(config.error, /no \[standards\] table/);
  });

  it("fails closed when lines is not a whole number of lines (#586)", () => {
    const config = parseStandardsConfig(
      standards('documents = ["CONTRIBUTING.md"]\nlines = "500"'),
    );

    assert.match(config.error, /lines is not a whole number/);
  });

  it("fails closed when documents names no document (#586)", () => {
    const config = parseStandardsConfig(standards("documents = []"));

    assert.match(config.error, /names no document/);
  });
});

describe("handSections", () => {
  it("holds the whole section a marker names, and hands the rest (#586)", () => {
    const { lines, held } = handSections([
      "### Type Checking — held by: `pnpm typecheck`",
      "",
      "Oracle: `pnpm typecheck`.",
      "",
      "## 10. Versioning",
      "",
      "Semantic Versioning.",
    ]);

    assert.equal(held, 1);
    assert.deepEqual(lines, ["## 10. Versioning", "", "Semantic Versioning."]);
  });

  it("hands a section marked `held by: —`, stripping only the marker (#586)", () => {
    const { lines, held } = handSections([
      "### What the Implement Stage Runs — held by: —",
      "A person reads the round's reply.",
    ]);

    assert.equal(held, 0);
    assert.deepEqual(lines, [
      "### What the Implement Stage Runs",
      "A person reads the round's reply.",
    ]);
  });

  it("reads a marker inside parentheses, after a hyphen (#586)", () => {
    const { lines, held } = handSections([
      "## Barrel Files (held by: scripts/check-boundaries.mjs)",
      "A module exposes its surface through a barrel.",
    ]);

    assert.equal(held, 1);
    assert.deepEqual(lines, []);
  });

  it("hands a heading that says `held by` without naming an oracle (#586)", () => {
    const { lines, held } = handSections([
      "### Event Handler Naming held by the review",
      "Prefix with `on`.",
    ]);

    assert.equal(held, 0);
    assert.deepEqual(lines, [
      "### Event Handler Naming held by the review",
      "Prefix with `on`.",
    ]);
  });

  it("splits at a heading inside a code fence, as the engine does (#586)", () => {
    const { lines, held } = handSections([
      "### Linting — held by: `pnpm lint`",
      "Run it on every slice.",
      "```text",
      "# not a heading in Markdown",
      "```",
      "After the fence.",
    ]);

    assert.equal(held, 1);
    assert.deepEqual(lines, [
      "# not a heading in Markdown",
      "```",
      "After the fence.",
    ]);
  });

  it("strips the document's leading and trailing blank lines (#586)", () => {
    const { lines } = handSections(["", "", "## Branch Naming", ""]);

    assert.deepEqual(lines, ["## Branch Naming"]);
  });
});

describe("standardsWindow", () => {
  const documents = {
    "a.md": document([
      "## A — held by: `pnpm lint`",
      "hidden",
      "hidden too",
      "## B",
      "one",
      "two",
      "three",
      "four",
    ]),
    "b.md": document(["## C", "one"]),
  };

  const rows = standardsWindow(
    { documents: ["a.md", "b.md"], lines: 3 },
    (path) => documents[path],
  );

  it("applies the window after the held sections are gone (#586)", () => {
    assert.deepEqual(rows[0], {
      document: "a.md",
      lines: 5,
      handed: 3,
      withheld: 2,
      held: 1,
      missing: false,
    });
  });

  it("hands a document that fits whole, withholding nothing (#586)", () => {
    assert.deepEqual(rows[1], {
      document: "b.md",
      lines: 2,
      handed: 2,
      withheld: 0,
      held: 0,
      missing: false,
    });
  });

  it("reports a document it cannot read as missing rather than empty (#586)", () => {
    const [missing] = standardsWindow(
      { documents: ["gone.md"], lines: 10 },
      () => {
        throw new Error("no such file");
      },
    );

    assert.equal(missing.missing, true);
    assert.equal(missing.withheld, 0);
  });
});

describe("check-standards-window", () => {
  it("passes when every document fits the window it declares (#586)", () => {
    const root = rootFor({
      config: standards('documents = ["CONTRIBUTING.md"]\nlines = 4'),
      documents: {
        "CONTRIBUTING.md": document([
          "## A — held by: `pnpm lint`",
          "hidden",
          "## B",
          "one",
          "## C",
          "three",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(
      result.output,
      /standards-window: CONTRIBUTING\.md hands 4 of 4 line\(s\), 1 held by a check\. Window 4, nothing withheld\./,
    );
  });

  it("fails naming the document, its lines, the window and both remedies (#586)", () => {
    const root = rootFor({
      config: standards('documents = ["CONTRIBUTING.md"]\nlines = 4'),
      documents: {
        "CONTRIBUTING.md": document([
          "## A",
          "one",
          "two",
          "three",
          "four",
          "five",
        ]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /::error::CONTRIBUTING\.md hands 4 of its 6 line\(s\) under a window of 4, so 2 are withheld from every stage/,
    );
    assert.match(result.output, /held by: <command>/);
    assert.match(result.output, /raise \[standards\] lines in factory\.toml/);
  });

  it("fails closed when a document it names cannot be read (#586)", () => {
    const root = rootFor({
      config: standards('documents = ["CONTRIBUTING.md"]\nlines = 4'),
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /::error::CONTRIBUTING\.md is named by \[standards\] documents and cannot be read/,
    );
  });

  it("counts each document's window separately (#586)", () => {
    const root = rootFor({
      config: standards(
        'documents = ["CONTRIBUTING.md", "docs/design/adr/README.md"]\nlines = 2',
      ),
      documents: {
        "CONTRIBUTING.md": document(["## A", "one"]),
        "docs/design/adr/README.md": document(["## B", "one", "two", "three"]),
      },
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /docs\/design\/adr\/README\.md hands 2 of its 4 line\(s\) under a window of 2, so 2 are withheld/,
    );
    assert.doesNotMatch(result.output, /CONTRIBUTING\.md hands/);
  });
});
