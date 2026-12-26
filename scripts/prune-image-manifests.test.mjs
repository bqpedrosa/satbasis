import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { pruneLockfile, prunePackageJson } from "./prune-image-manifests.mjs";

const SCRIPT = fileURLToPath(
  new URL("./prune-image-manifests.mjs", import.meta.url),
);
const LOCKFILE = fileURLToPath(new URL("../pnpm-lock.yaml", import.meta.url));
const MANIFEST = fileURLToPath(new URL("../package.json", import.meta.url));
const OBSERVE = "@dark-factory/observe";

const LOCK = `---
lockfileVersion: '9.0'

importers:

  .:
    devDependencies:
      '@biomejs/biome':
        specifier: 2.6.10
        version: 2.6.10
      '${OBSERVE}':
        specifier: github:bqpedrosa/dark-factory#observe-v0.2.1&path:plugins/observe
        version: git+https://github.com/bqpedrosa/dark-factory.git#8ae07cd3c8987d0e1f169fa3cf6bc96e0846621c&path:plugins/observe
      knip:
        specifier: 6.52.0
        version: 6.52.0

packages:

  '@biomejs/biome@2.6.10':
    resolution: {integrity: sha512-a}

  '${OBSERVE}@git+https://github.com/bqpedrosa/dark-factory.git#abc&path:plugins/observe':
    resolution: {commit: abc, path: plugins/observe, repo: https://github.com/bqpedrosa/dark-factory.git, type: git}
    hasBin: true

  'knip@6.52.0':
    resolution: {integrity: sha512-b}

snapshots:

  '${OBSERVE}@git+https://github.com/bqpedrosa/dark-factory.git#abc&path:plugins/observe': {}

  '@biomejs/biome@2.6.10': {}

  'knip@6.52.0': {}
`;

describe("prunePackageJson", () => {
  it("removes the private dev dependency and keeps the rest of the manifest", () => {
    const source = `${JSON.stringify(
      {
        name: "zk-sats",
        private: true,
        devDependencies: {
          "@biomejs/biome": "2.6.10",
          [OBSERVE]:
            "github:bqpedrosa/dark-factory#observe-v0.2.1&path:plugins/observe",
          knip: "6.52.0",
        },
      },
      null,
      2,
    )}\n`;

    const pruned = JSON.parse(prunePackageJson(source));

    assert.deepEqual(Object.keys(pruned.devDependencies), [
      "@biomejs/biome",
      "knip",
    ]);
    assert.equal(pruned.name, "zk-sats");
  });

  it("is deterministic and idempotent", () => {
    const source = readFileSync(MANIFEST, "utf8");
    const once = prunePackageJson(source);

    assert.equal(prunePackageJson(once), once);
    assert.equal(prunePackageJson(source), once);
    assert.equal(once.includes(OBSERVE), false);
  });

  it("refuses a private dependency outside devDependencies", () => {
    const source = JSON.stringify({
      dependencies: { [OBSERVE]: "github:bqpedrosa/dark-factory" },
    });

    assert.throws(
      () => prunePackageJson(source),
      /not dev-only; refusing to prune it/,
    );
  });
});

describe("pruneLockfile", () => {
  it("removes the root importer entry, package metadata and snapshot", () => {
    const pruned = pruneLockfile(LOCK);

    assert.equal(pruned.includes(OBSERVE), false);
    assert.equal(pruned.includes("bqpedrosa/dark-factory"), false);
    assert.match(pruned, /'@biomejs\/biome':\n\s+specifier: 2\.6\.10/);
    assert.match(
      pruned,
      /'knip@6\.52\.0':\n\s+resolution: \{integrity: sha512-b\}/,
    );
  });

  it("leaves the real lockfile valid and free of the private repository", () => {
    const source = readFileSync(LOCKFILE, "utf8");
    const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
    const pruned = pruneLockfile(source);

    assert.equal(pruned.includes(OBSERVE), false);
    assert.equal(pruned.includes("bqpedrosa/dark-factory"), false);
    assert.equal(pruned.includes(manifest.packageManager), true);
    assert.equal(pruneLockfile(pruned), pruned);
  });

  it("does not remove a package whose name merely starts with the private one", () => {
    const source = `---
lockfileVersion: '9.0'

importers:

  .:
    devDependencies:
      '@dark-factory/observe-extra':
        specifier: 1.0.0
        version: 1.0.0

packages:

  '@dark-factory/observe-extra@1.0.0':
    resolution: {integrity: sha512-c}

snapshots:

  '@dark-factory/observe-extra@1.0.0': {}
`;

    const pruned = pruneLockfile(source);

    assert.equal(pruned, source);
  });

  it("refuses a private dependency in a runtime importer map", () => {
    const source = `---
lockfileVersion: '9.0'

importers:

  .:
    dependencies:
      '${OBSERVE}':
        specifier: 1.0.0
        version: 1.0.0
`;

    assert.throws(() => pruneLockfile(source), /not dev-only/);
  });

  it("fails when a private reference survives outside the sections it prunes", () => {
    const source = `---
lockfileVersion: '9.0'

importers:

  .:
    devDependencies:
      '${OBSERVE}':
        specifier: 1.0.0
        version: 1.0.0
    dependenciesMeta:
      '${OBSERVE}': {}

packages: {}

snapshots: {}
`;

    assert.throws(
      () => pruneLockfile(source),
      /pruned lockfile still references @dark-factory\/observe/,
    );
  });
});

describe("prune-image-manifests CLI", () => {
  it("rewrites the named directory's copies and leaves the originals alone", () => {
    const directory = mkdtempSync(join(tmpdir(), "prune-image-manifests-"));
    const manifestPath = join(directory, "package.json");
    const lockfilePath = join(directory, "pnpm-lock.yaml");
    const manifest = readFileSync(MANIFEST, "utf8");
    const lockfile = readFileSync(LOCKFILE, "utf8");

    try {
      writeFileSync(manifestPath, manifest);
      writeFileSync(lockfilePath, lockfile);

      const result = spawnSync(process.execPath, [SCRIPT, directory], {
        encoding: "utf8",
      });

      assert.equal(result.status, 0);
      assert.equal(result.stdout, "");
      assert.equal(readFileSync(manifestPath, "utf8").includes(OBSERVE), false);
      assert.equal(readFileSync(lockfilePath, "utf8").includes(OBSERVE), false);
      assert.equal(readFileSync(MANIFEST, "utf8").includes(OBSERVE), true);
      assert.equal(readFileSync(LOCKFILE, "utf8").includes(OBSERVE), true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
