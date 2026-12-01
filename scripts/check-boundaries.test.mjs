import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-boundaries.mjs",
);

const roots = [];

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

const writeTree = (files) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "check-boundaries-")));
  roots.push(root);

  for (const [name, source] of Object.entries(files)) {
    mkdirSync(join(root, dirname(name)), { recursive: true });
    writeFileSync(join(root, name), source);
  }

  return root;
};

const invoke = (root, args) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, ...args], {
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

// The script takes the roots it walks from argv and the core tree from cwd, so
// a fixture root holding both exercises both walks.
const run = (root, walked = ["apps/web/src"]) =>
  invoke(
    root,
    walked.map((entry) => join(root, entry)),
  );

const runDefault = (root) => invoke(root, []);

describe("check-boundaries", () => {
  it("refuses a production file that re-exports a test helper, as #443 did", () => {
    const root = writeTree({
      "apps/web/src/fixtures/index.ts":
        'export { parse } from "../test/strike-csv";\n',
      "apps/web/src/test/strike-csv.ts": "export const parse = () => null;\n",
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /§8\.4 apps\/web\/src\/fixtures\/index\.ts/);
    assert.match(result.output, /\.\.\/test\/strike-csv/);
    assert.match(result.output, /1 violation\(s\)/);
  });

  it("leaves a test file importing a test helper alone", () => {
    const root = writeTree({
      "apps/web/src/lib/health.test.ts":
        'import { ledger } from "../test/ledger-events";\n',
      "apps/web/src/test/ledger-events.ts": "export const ledger = 1;\n",
    });

    assert.equal(run(root).status, 0);
  });

  it("leaves a helper under test/ importing its sibling alone", () => {
    const root = writeTree({
      "apps/web/src/test/query-wrapper.ts":
        'import { clock } from "./clock";\n',
      "apps/web/src/test/clock.ts": "export const clock = 1;\n",
    });

    assert.equal(run(root).status, 0);
  });

  it("leaves a fixture import alone", () => {
    const root = writeTree({
      "apps/web/src/lib/thing.ts":
        'import { parse } from "../fixtures/strike-csv";\n',
      "apps/web/src/fixtures/strike-csv.ts":
        "export const parse = () => null;\n",
    });

    assert.equal(run(root).status, 0);
  });

  it("recognises the alias form of the same reach", () => {
    const root = writeTree({
      "apps/web/src/components/thing.tsx":
        'import { wrap } from "@/test/query-wrapper";\n',
      "apps/web/src/test/query-wrapper.ts": "export const wrap = () => null;\n",
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /§8\.4 apps\/web\/src\/components\/thing\.tsx/);
    assert.match(result.output, /@\/test\/query-wrapper/);
  });

  it("holds the rule in packages/core too, and spares its tests", () => {
    const root = writeTree({
      "apps/web/src/keep.ts": "export const keep = 1;\n",
      "packages/core/src/store.ts":
        'export { ledger } from "./test/ledger-events";\n',
      "packages/core/src/store.test.ts":
        'import { ledger } from "./test/ledger-events";\n',
      "packages/core/src/test/ledger-events.ts": "export const ledger = 1;\n",
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /§8\.4 packages\/core\/src\/store\.ts/);
    assert.doesNotMatch(result.output, /store\.test\.ts/);
  });

  it("walks every root on the invocation pnpm lint uses", () => {
    const root = writeTree({
      "apps/web/src/lib/index.ts": 'export { env } from "./env";\n',
      "apps/web/src/lib/env.ts": "export const env = {};\n",
      "apps/web/src/features/probe.ts": 'import { env } from "@/lib/env";\n',
      "apps/api/src/features/chain/index.ts":
        'export { createChainConfig } from "./chain.config";\n',
      "apps/api/src/features/chain/chain.config.ts":
        "export const createChainConfig = () => null;\n",
      "apps/api/src/routes/probe.ts":
        'import { createChainConfig } from "../features/chain/chain.config";\n',
      "apps/api/scripts/probe.ts":
        'import { createChainConfig } from "../src/features/chain/chain.config";\n',
    });

    const result = runDefault(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /3 violation\(s\)/);
    assert.match(result.output, /apps\/web\/src\/features\/probe\.ts/);
    assert.match(result.output, /apps\/api\/src\/routes\/probe\.ts/);
    assert.match(result.output, /apps\/api\/scripts\/probe\.ts/);
  });

  it("refuses an internal path in apps/api under the relative form", () => {
    const root = writeTree({
      "apps/api/src/features/chain/index.ts":
        'export { createChainConfig } from "./chain.config";\n',
      "apps/api/src/features/chain/chain.config.ts":
        "export const createChainConfig = () => null;\n",
      "apps/api/src/lib/index.ts": 'export { env } from "./env";\n',
      "apps/api/src/lib/env.ts": "export const env = {};\n",
      "apps/api/scripts/probe-chain.ts":
        'import { createChainConfig } from "../src/features/chain/chain.config";\nimport { env } from "../src/lib/env";\n',
    });

    const result = run(root, ["apps/api/src", "apps/api/scripts"]);

    assert.equal(result.status, 1);
    assert.match(result.output, /§4\.8 apps\/api\/scripts\/probe-chain\.ts/);
    assert.match(result.output, /imports createChainConfig from/);
    assert.match(result.output, /imports env from/);
    assert.match(result.output, /barrel \.\.\/src\/features\/chain/);
    assert.doesNotMatch(result.output, /@\/\.\.\//);
  });

  it("keeps the alias form in the web root", () => {
    const root = writeTree({
      "apps/web/src/lib/index.ts": 'export { env } from "./env";\n',
      "apps/web/src/lib/env.ts": "export const env = {};\n",
      "apps/web/src/features/thing.ts": 'import { env } from "@/lib/env";\n',
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /§4\.8 apps\/web\/src\/features\/thing\.ts/);
    assert.match(result.output, /barrel @\/lib/);
  });

  it("allows an internal path the barrel withholds and a directory with no barrel", () => {
    const root = writeTree({
      "apps/api/src/features/chain/index.ts":
        'export { createChainConfig } from "./chain.config";\n',
      "apps/api/src/features/chain/chain.config.ts":
        "export const createChainConfig = () => null;\n",
      "apps/api/src/features/chain/chain.port.ts":
        "export const createChainPort = () => null;\n",
      "apps/api/src/limits/limit.ts":
        "export const createLimit = () => null;\n",
      "apps/api/scripts/probe.ts":
        'import { createChainPort } from "../src/features/chain/chain.port";\nimport { createLimit } from "../src/limits/limit";\n',
    });

    assert.equal(run(root, ["apps/api/src", "apps/api/scripts"]).status, 0);
  });

  it("leaves a same-directory specifier alone in apps/api", () => {
    const root = writeTree({
      "apps/api/src/features/chain/index.ts":
        'export { createChainConfig } from "./chain.config";\n',
      "apps/api/src/features/chain/chain.config.ts":
        "export const createChainConfig = () => null;\n",
      "apps/api/src/features/chain/runner.ts":
        'import { createChainConfig } from "./chain.config";\n',
    });

    assert.equal(run(root, ["apps/api/src"]).status, 0);
  });

  it("refuses a nameless internal path as this module", () => {
    const root = writeTree({
      "apps/api/src/features/chain/index.ts":
        'export { createChainConfig } from "./chain.config";\n',
      "apps/api/src/features/chain/chain.config.ts":
        "export const createChainConfig = () => null;\n",
      "apps/api/scripts/side-effect.ts":
        'import "../src/features/chain/chain.config";\n',
      "apps/api/scripts/namespace.ts":
        'import * as config from "../src/features/chain/chain.config";\n\nexport const read = () => config;\n',
    });

    const result = run(root, ["apps/api/src", "apps/api/scripts"]);

    assert.equal(result.status, 1);
    assert.match(result.output, /2 violation\(s\)/);
    assert.match(result.output, /imports this module from/);
  });
});
