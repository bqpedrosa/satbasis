import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { checkHeader, checkMessage } from "./lib/commit-message.mjs";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-commits.mjs",
);
const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const SIGNED_MESSAGE =
  "feat(scripts): enforce dco sign-off on commits\n\n" +
  "The commit-message checker requires a sign-off trailer.\n\n" +
  "Signed-off-by: Bernardo Pedrosa <81019240+bqpedrosa@users.noreply.github.com>\n";
const UNSIGNED_MESSAGE = "feat(scripts): enforce dco sign-off on commits\n";
const MALFORMED_MESSAGE =
  "feat(scripts): enforce dco sign-off on commits\n\n" +
  "Signed-off-by: Bernardo Pedrosa\n";
const SIGNED_BUT_INVALID_HEADER =
  "feat: Add the thing\n\n" +
  "Signed-off-by: Bernardo Pedrosa <81019240+bqpedrosa@users.noreply.github.com>\n";
const SIGNED_BUT_GENERATED =
  "feat(scripts): enforce dco sign-off on commits\n\n" +
  "Generated-By: pi\n\n" +
  "Signed-off-by: Bernardo Pedrosa <81019240+bqpedrosa@users.noreply.github.com>\n";
const SIGNED_BUT_LONG_BODY =
  "feat(scripts): enforce dco sign-off on commits\n\n" +
  `${"word ".repeat(20).trim()}\n\n` +
  "Signed-off-by: Bernardo Pedrosa <81019240+bqpedrosa@users.noreply.github.com>\n";

const baseEnv = () => {
  const env = { ...process.env };
  delete env.FACTORY_COMMIT_ARTIFACT;
  return env;
};

const tempFactoryDir = (t, options = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "zk-sats-commits-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const signoff = options.signoff ?? false;
  writeFileSync(join(dir, "factory.toml"), `[commit]\nsignoff = ${signoff}\n`);
  return dir;
};

const spawnStdin = (t, message, options = {}) => {
  const cwd =
    options.cwd ?? tempFactoryDir(t, { signoff: options.signoff ?? false });
  const env = baseEnv();
  if (options.env !== undefined) Object.assign(env, options.env);
  return spawnSync(
    process.execPath,
    [SCRIPT, "--stdin", ...(options.args ?? [])],
    {
      cwd,
      input: message,
      encoding: "utf8",
      env,
    },
  );
};

const gitEnv = (cwd, overrides = {}) => ({
  ...baseEnv(),
  HOME: cwd,
  XDG_CONFIG_HOME: join(cwd, ".config"),
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Test Author",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test Author",
  GIT_COMMITTER_EMAIL: "test@example.com",
  ...overrides,
});

const gitRun = (cwd, args, options = {}) =>
  spawnSync("git", ["-c", "commit.gpgsign=false", ...args], {
    cwd,
    input: options.input,
    encoding: "utf8",
    env: gitEnv(cwd, options.env),
  });

const commit = (cwd, message, options = {}) => {
  const result = gitRun(
    cwd,
    [
      "commit",
      "--allow-empty",
      "--no-gpg-sign",
      "--cleanup=verbatim",
      "-F",
      "-",
    ],
    { input: message, env: options.env },
  );
  assert.equal(result.status, 0, result.stderr);
  const head = gitRun(cwd, ["rev-parse", "HEAD"]);
  assert.equal(head.status, 0, head.stderr);
  return head.stdout.trim();
};

const tempRangeRepo = (t) => {
  const dir = tempFactoryDir(t, { signoff: true });
  const init = gitRun(dir, ["init", "-q"]);
  assert.equal(init.status, 0, init.stderr);
  const base = commit(dir, "chore: seed the repository\n");
  return { dir, base };
};

const spawnRange = (cwd, range) =>
  spawnSync(process.execPath, [SCRIPT, range], {
    cwd,
    encoding: "utf8",
    env: baseEnv(),
  });

const rangeResult = (t, ...messages) => {
  const { dir, base } = tempRangeRepo(t);
  for (const message of messages) {
    if (typeof message === "string") commit(dir, message);
    else commit(dir, message.message, message);
  }
  return spawnRange(dir, `${base}..HEAD`);
};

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
  it("passes a conforming subject the way the commit gate hands it over (#586)", (t) => {
    const result = spawnStdin(t, "docs(adr): record the decision\n", {
      signoff: false,
    });
    assert.equal(result.status, 0);
    assert.match(result.stdout, /conforms to the commit-message contract/);
  });

  it("refuses a bare ticket title at exit 1, naming the grammar (#586)", (t) => {
    const result = spawnStdin(t, "Record the valuation in the record\n", {
      signoff: false,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /does not read as <type>/);
  });
});

describe("check-commits --stdin with sign-off enabled (#796)", () => {
  it("passes a conforming signed commit in --stdin mode (#796)", (t) => {
    const result = spawnStdin(t, SIGNED_MESSAGE, { signoff: true });
    assert.equal(result.status, 0);
    assert.match(result.stdout, /conforms to the commit-message contract/);
  });

  it("refuses an unsigned commit in --stdin mode and names the required trailer (#796)", (t) => {
    const result = spawnStdin(t, UNSIGNED_MESSAGE, { signoff: true });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /missing required trailer/);
    assert.match(result.stderr, /Signed-off-by: Name <email>/);
  });

  it("refuses a malformed sign-off in --stdin mode and names the required trailer (#796)", (t) => {
    const result = spawnStdin(t, MALFORMED_MESSAGE, { signoff: true });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /malformed Signed-off-by trailer/);
    assert.match(result.stderr, /Signed-off-by: Name <email>/);
  });

  it("still enforces header, body and trailer rules with sign-off enabled (#796)", (t) => {
    const header = spawnStdin(t, SIGNED_BUT_INVALID_HEADER, {
      signoff: true,
    });
    assert.equal(header.status, 1);
    assert.match(header.stderr, /starts with a capital letter/);

    const trailer = spawnStdin(t, SIGNED_BUT_GENERATED, { signoff: true });
    assert.equal(trailer.status, 1);
    assert.match(trailer.stderr, /trailer is not added/);

    const body = spawnStdin(t, SIGNED_BUT_LONG_BODY, { signoff: true });
    assert.equal(body.status, 0);
    assert.match(body.stderr, /wraps the body at 72/);
  });

  it("exempts pr-title.txt named by FACTORY_COMMIT_ARTIFACT, but still checks its subject (#796)", (t) => {
    const valid = spawnStdin(
      t,
      "feat(scripts): enforce dco sign-off on commits\n",
      {
        signoff: true,
        env: { FACTORY_COMMIT_ARTIFACT: "pr-title.txt" },
      },
    );
    assert.equal(valid.status, 0);

    const invalid = spawnStdin(t, "Record the valuation in the record\n", {
      signoff: true,
      env: { FACTORY_COMMIT_ARTIFACT: "pr-title.txt" },
    });
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /does not read as <type>/);
  });

  it("exempts pr-title.txt named by the rendered path argument, but still checks its subject (#796)", (t) => {
    const dir = tempFactoryDir(t, { signoff: true });
    const artifact = join(dir, "pr-title.txt");

    const valid = spawnStdin(
      t,
      "feat(scripts): enforce dco sign-off on commits\n",
      { cwd: dir, args: [artifact] },
    );
    assert.equal(valid.status, 0);

    const invalid = spawnStdin(t, "Record the valuation in the record\n", {
      cwd: dir,
      args: [artifact],
    });
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /does not read as <type>/);
  });

  it("enforces the repository opt-in in factory.toml (#796)", (t) => {
    const unsigned = spawnStdin(t, UNSIGNED_MESSAGE, { cwd: REPO_ROOT });
    assert.equal(unsigned.status, 1);
    assert.match(unsigned.stderr, /Signed-off-by: Name <email>/);

    const signed = spawnStdin(t, SIGNED_MESSAGE, { cwd: REPO_ROOT });
    assert.equal(signed.status, 0);
  });
});

describe("check-commits range mode (#796)", () => {
  it("passes a conforming signed commit in range mode (#796)", (t) => {
    const result = rangeResult(t, SIGNED_MESSAGE);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Checked 1 commit\(s\)/);
  });

  it("refuses an unsigned commit in range mode and names the required trailer (#796)", (t) => {
    const result = rangeResult(t, UNSIGNED_MESSAGE);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /missing required trailer/);
    assert.match(result.stderr, /Signed-off-by: Name <email>/);
  });

  it("refuses a malformed sign-off in range mode and names the required trailer (#796)", (t) => {
    const result = rangeResult(t, MALFORMED_MESSAGE);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /malformed Signed-off-by trailer/);
    assert.match(result.stderr, /Signed-off-by: Name <email>/);
  });

  it("skips merge, revert and dependency-bot commits in range mode (#796)", (t) => {
    const result = rangeResult(
      t,
      "Merge branch 'main' into feature\n",
      'Revert "feat(scripts): enforce dco sign-off"\n',
      {
        message: "chore(deps): bump the commit checker\n",
        env: {
          GIT_AUTHOR_NAME: "dependabot[bot]",
          GIT_AUTHOR_EMAIL: "49699333+dependabot[bot]@users.noreply.github.com",
          GIT_COMMITTER_NAME: "dependabot[bot]",
          GIT_COMMITTER_EMAIL:
            "49699333+dependabot[bot]@users.noreply.github.com",
        },
      },
      SIGNED_MESSAGE,
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Checked 1 commit\(s\), skipped 3/);
  });

  it("still enforces header and trailer rules in range mode with sign-off enabled (#796)", (t) => {
    const result = rangeResult(
      t,
      SIGNED_BUT_INVALID_HEADER,
      SIGNED_BUT_GENERATED,
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /starts with a capital letter/);
    assert.match(result.stderr, /trailer is not added/);
  });

  it("checks only the requested range and does not rescan historical commits (#796)", (t) => {
    const dir = tempFactoryDir(t, { signoff: true });
    const init = gitRun(dir, ["init", "-q"]);
    assert.equal(init.status, 0, init.stderr);
    commit(dir, "Record an unsigned historical change\n");
    const base = commit(dir, "chore: another unsigned historical change\n");
    commit(dir, SIGNED_MESSAGE);
    const result = spawnRange(dir, `${base}..HEAD`);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Checked 1 commit\(s\)/);
  });
});
