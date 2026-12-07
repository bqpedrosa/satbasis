import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, rmSync, statSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  corpusArguments,
  corpusEnv,
  corpusScript,
  TEMP_DIRECTORY,
} from "./mwg.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "mwg.mjs");
const ROOT = dirname(HERE);

/** The runner as a stage meets it: a child process whose stdout and status are
 * what the stage reads. */
const run = (...argv) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...argv], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, stdout };
  } catch (error) {
    return { status: error.status, stdout: error.stdout ?? "" };
  }
};

const refusal = (code) => {
  const error = new Error("Cannot find package");
  error.code = code;
  throw error;
};

describe("corpusArguments", () => {
  it("keeps a two-word query one argument", () => {
    const argv = corpusArguments(["search", "native dialog element"]);

    assert.deepEqual(argv, ["search", "native dialog element"]);
    assert.equal(argv.length, 2);
  });

  it("drops the separator pnpm appends verbatim", () => {
    assert.deepEqual(corpusArguments(["--", "retrieve", "dialog"]), [
      "retrieve",
      "dialog",
    ]);
  });

  it("leaves a later separator alone, since the CLI owns it", () => {
    assert.deepEqual(corpusArguments(["retrieve", "--", "dialog"]), [
      "retrieve",
      "--",
      "dialog",
    ]);
  });
});

describe("corpusEnv", () => {
  it("points every tempdir name the platforms read at the same directory", () => {
    const env = corpusEnv("/repo/.factory/tmp", { PATH: "/usr/bin" });

    assert.equal(env.TMPDIR, "/repo/.factory/tmp");
    assert.equal(env.TEMP, "/repo/.factory/tmp");
    assert.equal(env.TMP, "/repo/.factory/tmp");
  });

  it("turns telemetry off and keeps the environment it was handed", () => {
    const env = corpusEnv("/repo/.factory/tmp", { PATH: "/usr/bin" });

    assert.equal(env.DISABLE_TELEMETRY, "1");
    assert.equal(env.PATH, "/usr/bin");
  });
});

describe("corpusScript", () => {
  it("resolves the CLI the installed package declares", () => {
    const script = corpusScript();

    assert.match(script, /modern-web-guidance[\\/]modern-web\.mjs$/);
    assert.ok(existsSync(script));
  });

  it("answers null where the tree carries no installed copy", () => {
    const script = corpusScript({ resolve: () => refusal("MODULE_NOT_FOUND") });

    assert.equal(script, null);
  });

  it("rethrows a refusal that is not a missing module", () => {
    assert.throws(
      () => corpusScript({ resolve: () => refusal("EACCES") }),
      /Cannot find package/,
    );
  });
});

describe("the runner", () => {
  it("prints the guide ids the stage asked for", () => {
    const { status, stdout } = run("search", "native dialog element");

    assert.equal(status, 0);
    assert.ok(JSON.parse(stdout).some((guide) => guide.id === "dialog"));
  });

  it("hands the stage the CLI's own refusal", () => {
    const { status } = run("not-a-command");

    assert.equal(status, 1);
  });

  it("creates the directory it points the CLI at, inside the repository", () => {
    run("search", "native dialog element");

    assert.ok(statSync(TEMP_DIRECTORY).isDirectory());
    assert.ok(TEMP_DIRECTORY.startsWith(`${ROOT}${sep}`));
  });

  it("saves a guide too large to print inside the repository", () => {
    const { status, stdout } = run("retrieve", "accessibility");
    const saved = /saved to (\S+) to prevent/.exec(stdout)?.[1];

    assert.equal(status, 0);
    assert.ok(saved !== undefined, `no saved path in: ${stdout.slice(0, 200)}`);
    assert.ok(saved.startsWith(`${TEMP_DIRECTORY}${sep}`));
    assert.ok(existsSync(saved));
    rmSync(saved);
  });
});
