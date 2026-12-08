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

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-clear-part-labels.mjs",
);

const PARTS = [
  "preferences",
  "locale",
  "ledger",
  "deposits",
  "sources",
  "statements",
  "strikeKeys",
  "chainState",
  "prices",
  "persistence",
];

const SIBLINGS = {
  title: "Delete all local data",
  description: "Everything in this browser is removed.",
  action: "Delete",
  confirmTitle: "Delete everything?",
  confirmDescription: "This cannot be undone.",
  confirmCancel: "Keep my data",
  confirmAction: "Delete everything",
  confirmPending: "Deleting…",
  partial: "Removed {removed}, but the rest could not be removed.",
};

const roots = [];

const declaration = (members) =>
  `export type LocalDataClearPart =\n${members
    .map((member) => `  | ${member}`)
    .join("\n")};\n`;

const quoted = (parts) => parts.map((part) => `"${part}"`);

const labelsFor = (parts, overrides = {}) =>
  Object.fromEntries(
    parts.map((part) => [
      part,
      Object.hasOwn(overrides, part) ? overrides[part] : `removed ${part}`,
    ]),
  );

const catalogue = (removed, siblings = {}) =>
  `${JSON.stringify({ Settings: { danger: { ...siblings, removed } } }, null, 2)}\n`;

const rootFor = ({ union, messages }) => {
  const root = mkdtempSync(join(tmpdir(), "check-clear-part-labels-"));

  roots.push(root);

  if (union !== undefined) {
    const file = join(root, "apps", "web", "src", "lib", "local-data.ts");

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, union);
  }

  if (messages !== undefined) {
    const file = join(root, "apps", "web", "messages", "en.json");

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, messages);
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

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("check-clear-part-labels", () => {
  it("accepts the ten parts when every one has a label", () => {
    const root = rootFor({
      union: declaration(quoted(PARTS)),
      messages: catalogue(labelsFor(PARTS)),
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(
      result.output,
      /checked 10 part\(s\), every one has a label at Settings\.danger\.removed/,
    );
  });

  it("accepts a union written on one line", () => {
    const parts = ["preferences", "locale"];
    const root = rootFor({
      union: `export type LocalDataClearPart = ${parts.map((part) => `"${part}"`).join(" | ")};\n`,
      messages: catalogue(labelsFor(parts)),
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(result.output, /checked 2 part\(s\)/);
  });

  it("ignores a comment inside the union", () => {
    const root = rootFor({
      union: [
        "export type LocalDataClearPart =",
        '  | "preferences" // | "phantom"',
        '  /* | "ghost" */',
        '  | "locale";',
        "",
      ].join("\n"),
      messages: catalogue(labelsFor(["preferences", "locale"])),
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(result.output, /checked 2 part\(s\)/);
  });

  it("rejects a part with no label, naming the part and the catalogue", () => {
    const root = rootFor({
      union: declaration(quoted(PARTS)),
      messages: catalogue(
        labelsFor(PARTS.filter((part) => part !== "chainState")),
      ),
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /clear-part-labels: chainState has no label at Settings\.danger\.removed\.chainState in apps\/web\/messages\/en\.json/,
    );
    assert.match(result.output, /1 violation\(s\)/);
  });

  it("rejects a label no part names, naming the label and the catalogue", () => {
    const parts = PARTS.filter((part) => part !== "chainState");
    const root = rootFor({
      union: declaration(quoted(parts)),
      messages: catalogue({
        ...labelsFor(parts),
        chainState: "the derived chain state",
      }),
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /Settings\.danger\.removed\.chainState in apps\/web\/messages\/en\.json names no part of LocalDataClearPart/,
    );
    assert.match(result.output, /1 violation\(s\)/);
  });

  it("rejects a part whose label is not a string", () => {
    const root = rootFor({
      union: declaration(quoted(PARTS)),
      messages: catalogue(
        labelsFor(PARTS, {
          ledger: { nested: "the ledger" },
          prices: null,
        }),
      ),
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /ledger has no label at .*removed\.ledger/);
    assert.match(result.output, /prices has no label at .*removed\.prices/);
  });

  it("rejects a part whose label is empty, naming the part and the catalogue", () => {
    const root = rootFor({
      union: declaration(quoted(PARTS)),
      messages: catalogue(labelsFor(PARTS, { locale: "" })),
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /clear-part-labels: locale has no label at Settings\.danger\.removed\.locale in apps\/web\/messages\/en\.json/,
    );
    assert.match(result.output, /1 violation\(s\)/);
  });

  it("ignores Settings.danger's siblings", () => {
    const root = rootFor({
      union: declaration(quoted(PARTS)),
      messages: catalogue(labelsFor(PARTS), SIBLINGS),
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(result.output, /checked 10 part\(s\)/);
  });

  it("does not let a Settings.danger sibling satisfy a part", () => {
    const parts = PARTS.filter((part) => part !== "prices");
    const root = rootFor({
      union: declaration(quoted(PARTS)),
      messages: catalogue(labelsFor(parts), {
        ...SIBLINGS,
        prices: "the cached prices",
      }),
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /prices has no label at .*removed\.prices/);
    assert.doesNotMatch(result.output, /names no part/);
    assert.match(result.output, /1 violation\(s\)/);
  });

  it("fails closed when the union file is absent", () => {
    const root = rootFor({ messages: catalogue(labelsFor(PARTS)) });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /cannot read apps\/web\/src\/lib\/local-data\.ts/,
    );
  });

  it("fails closed when the catalogue is absent", () => {
    const root = rootFor({ union: declaration(quoted(PARTS)) });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /cannot read apps\/web\/messages\/en\.json/);
  });

  it("fails closed when the declaration is absent", () => {
    const root = rootFor({
      union: 'export type Other = "preferences";\n',
      messages: catalogue(labelsFor(PARTS)),
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /found no `export type LocalDataClearPart = …;`/,
    );
  });

  it("fails closed when the declaration holds no member", () => {
    const root = rootFor({
      union: "export type LocalDataClearPart = ;\n",
      messages: catalogue(labelsFor(PARTS)),
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /declares LocalDataClearPart with no member/);
  });

  it("fails closed when a member is another type name", () => {
    const root = rootFor({
      union: 'export type LocalDataClearPart = "preferences" | Locale;\n',
      messages: catalogue(labelsFor(["preferences"])),
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /member `Locale` of LocalDataClearPart in apps\/web\/src\/lib\/local-data\.ts is not a bare double-quoted string literal/,
    );
  });

  it("fails closed when a member is a template literal type", () => {
    const root = rootFor({
      union: 'export type LocalDataClearPart = "preferences" | `locale`;\n',
      messages: catalogue(labelsFor(["preferences"])),
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /member ``locale`` of LocalDataClearPart/);
  });

  it("fails closed when a member is an indexed access", () => {
    const root = rootFor({
      union:
        'export type LocalDataClearPart = "preferences" | Preferences["kind"];\n',
      messages: catalogue(labelsFor(["preferences"])),
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /member `Preferences\["kind"\]` of LocalDataClearPart/,
    );
  });

  it("fails closed when a member widens to string", () => {
    const root = rootFor({
      union: 'export type LocalDataClearPart = "preferences" | string;\n',
      messages: catalogue(labelsFor(["preferences"])),
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /member `string` of LocalDataClearPart/);
  });

  it("fails closed when the catalogue is not JSON", () => {
    const root = rootFor({
      union: declaration(quoted(PARTS)),
      messages: "{ not json\n",
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /apps\/web\/messages\/en\.json is not JSON/);
  });

  it("fails closed when the catalogue has no removed group", () => {
    const root = rootFor({
      union: declaration(quoted(PARTS)),
      messages: `${JSON.stringify({ Settings: { danger: SIBLINGS } }, null, 2)}\n`,
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /found no Settings\.danger\.removed object in apps\/web\/messages\/en\.json/,
    );
  });

  it("derives both sides from the tree: a fixture part the check's source never names is accepted, and refused when its label goes", () => {
    const source = readFileSync(SCRIPT, "utf8");

    assert.doesNotMatch(source, /moonPhase/);

    const parts = ["preferences", "locale", "moonPhase"];

    const accepted = run(
      rootFor({
        union: declaration(quoted(parts)),
        messages: catalogue(labelsFor(parts)),
      }),
    );

    assert.equal(accepted.status, 0);
    assert.match(accepted.output, /checked 3 part\(s\)/);

    const refused = run(
      rootFor({
        union: declaration(quoted(parts)),
        messages: catalogue(labelsFor(["preferences", "locale"])),
      }),
    );

    assert.equal(refused.status, 1);
    assert.match(refused.output, /moonPhase has no label/);
  });
});
