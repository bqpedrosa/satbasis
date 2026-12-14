import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { checkHeader, checkMessage } from "./lib/commit-message.mjs";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-commits.mjs",
);

const stdin = (message) =>
  spawnSync(process.execPath, [SCRIPT, "--stdin"], {
    input: message,
    encoding: "utf8",
  });

describe("checkHeader (#586)", () => {
  it("accepts a conventional subject with a scope (#586)", () => {
    assert.deepEqual(checkHeader("feat(api): add hmac signing"), []);
  });

  it("accepts a subject with no scope and a breaking marker (#586)", () => {
    assert.deepEqual(checkHeader("fix!: stop the leak"), []);
  });

  it("refuses a subject with no type prefix (#586)", () => {
    assert.match(
      checkHeader("Record the valuation in the record")[0],
      /does not read as <type>/,
    );
  });

  it("refuses a type the vocabulary does not carry (#586)", () => {
    assert.match(checkHeader("wip: something")[0], /type wip is not one of/);
  });

  it("refuses a capitalised or full-stopped description (#586)", () => {
    assert.match(
      checkHeader("feat: Add the thing")[0],
      /starts with a capital letter/,
    );
    assert.match(checkHeader("feat: add the thing.")[0], /ends with a period/);
  });

  it("refuses a scope with spaces or capitals (#586)", () => {
    assert.match(
      checkHeader("feat(My Api): add the thing")[0],
      /scope My Api must be lowercase/,
    );
  });
});

describe("checkMessage (#586)", () => {
  it("refuses a generated-by trailer in the body (#586)", () => {
    const { hard } = checkMessage("feat: add the thing\n\nGenerated-By: pi\n");
    assert.equal(hard.length, 1);
    assert.match(hard[0], /trailer is not added/);
  });

  it("warns, without refusing, when the body passes the wrap (#586)", () => {
    const long = `feat: add the thing\n\n${"word ".repeat(20).trim()}\n`;
    const { hard, soft } = checkMessage(long);
    assert.deepEqual(hard, []);
    assert.equal(soft.length, 1);
    assert.match(soft[0], /wraps the body at 72/);
  });

  it("spares a footer-shaped or single-word body line from the wrap (#586)", () => {
    const { hard, soft } = checkMessage(
      "feat: add the thing\n\n.value-which-is-long-but-one-word-0123456789\n",
    );
    assert.deepEqual(hard, []);
    assert.deepEqual(soft, []);
  });
});

describe("check-commits --stdin (#586)", () => {
  it("passes a conforming subject the way the commit gate hands it over (#586)", () => {
    const result = stdin("docs(adr): record the decision\n");
    assert.equal(result.status, 0);
    assert.match(result.stdout, /conforms to the commit-message contract/);
  });

  it("refuses a bare ticket title at exit 1, naming the grammar (#586)", () => {
    const result = stdin("Record the valuation in the record\n");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /does not read as <type>/);
  });
});
