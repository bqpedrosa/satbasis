import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  browserTargets,
  inventoryPaths,
  missingPages,
  pageFiles,
  routeOf,
} from "./check-browser-inventory.mjs";

const SCRIPT = fileURLToPath(
  new URL("./check-browser-inventory.mjs", import.meta.url),
);

const TARGET = `[browser]\nseries = "docs/metrics/series.ndjson"\n\n[[browser.targets]]\nid = "web"\nroot = "apps/web"\ncommand = "node scripts/observe.mjs"\ninventory = "apps/web/browser.toml"\n`;

const TARGET_CONFIG = (
  root = "apps/web",
  inventory = "apps/web/browser.toml",
) =>
  `[[browser.targets]]\nid = "web"\nroot = "${root}"\ncommand = "node scripts/observe.mjs"\ninventory = "${inventory}"\n`;

const tomlFor = (paths) =>
  `[routes.page]\npaths = [\n${paths.map((path) => `  "${path}",\n`).join("")}]\n`;

const writePage = (root, page) => {
  const file = join(root, page);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "export default function Page() {\n  return null;\n}\n");
};

const runInTree = ({
  config = TARGET,
  inventory = tomlFor(["apps/web/src/app/(app)/page.tsx"]),
  inventoryPath = "apps/web/browser.toml",
  pages = ["apps/web/src/app/(app)/page.tsx"],
} = {}) => {
  const root = mkdtempSync(join(tmpdir(), "browser-inventory-"));

  try {
    if (config !== null) writeFileSync(join(root, "factory.toml"), config);

    mkdirSync(join(root, "apps/web/src/app"), { recursive: true });

    if (inventory !== null) {
      const file = join(root, inventoryPath);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, inventory);
    }

    for (const page of pages) {
      writePage(root, page);
    }

    return spawnSync(process.execPath, [SCRIPT], {
      cwd: root,
      encoding: "utf8",
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

describe("browserTargets (#649)", () => {
  it("reads each target's root and inventory from factory.toml (#649)", () => {
    const result = browserTargets(TARGET);

    assert.deepEqual(result.targets, [
      {
        id: "web",
        root: "apps/web",
        inventory: "apps/web/browser.toml",
      },
    ]);
  });

  it("yields no target when the project declares no browser target (#649)", () => {
    assert.deepEqual(
      browserTargets('[commands]\nverify = "true"\n').targets,
      [],
    );
  });

  it("ignores keys outside the browser targets tables (#649)", () => {
    const result = browserTargets(
      `root = "elsewhere"\n[agents]\nstandard = "CONTRIBUTING.md"\n${TARGET}`,
    );

    assert.deepEqual(result.targets, [
      {
        id: "web",
        root: "apps/web",
        inventory: "apps/web/browser.toml",
      },
    ]);
  });

  it("fails when a target's root or inventory is not a string (#649)", () => {
    const result = browserTargets(
      `[[browser.targets]]\nid = "web"\nroot = 42\n`,
    );

    assert.equal(result.failure, "browser target `root` is not a string");
  });
});

describe("inventoryPaths (#649)", () => {
  it("collects the paths of every routes table (#649)", () => {
    const result = inventoryPaths(
      `[routes.home]\npath = "/"\npaths = [\n  "apps/web/src/app/(app)/page.tsx",\n]\n` +
        `[routes.activity]\npath = "/activity"\npaths = [\n  "apps/web/src/app/(app)/activity/page.tsx",\n  "apps/web/src/app/(app)/layout.tsx",\n]\n`,
    );

    assert.deepEqual([...result.paths].sort(), [
      "apps/web/src/app/(app)/activity/page.tsx",
      "apps/web/src/app/(app)/layout.tsx",
      "apps/web/src/app/(app)/page.tsx",
    ]);
  });

  it("does not count a page listed only under alsoWatch (#649)", () => {
    const result = inventoryPaths(
      `alsoWatch = [\n  "apps/web/src/app/(app)/secret/page.tsx",\n]\n` +
        tomlFor(["apps/web/src/app/(app)/page.tsx"]),
    );

    assert.equal(
      result.paths.has("apps/web/src/app/(app)/secret/page.tsx"),
      false,
    );
    assert.equal(result.paths.has("apps/web/src/app/(app)/page.tsx"), true);
  });

  it("fails closed when a paths array is never closed (#649)", () => {
    const result = inventoryPaths(
      `[routes.home]\npaths = [\n  "apps/web/src/app/(app)/page.tsx",\n`,
    );

    assert.equal(result.paths, undefined);
    assert.equal(result.failure, "a `paths` array is never closed");
  });

  it("fails closed when a paths array holds a non-string (#649)", () => {
    const result = inventoryPaths(`[routes.home]\npaths = [42]\n`);

    assert.equal(result.paths, undefined);
    assert.equal(
      result.failure,
      "a `paths` array holds something that is not a string",
    );
  });

  it("fails closed when no routes table declares paths (#649)", () => {
    const result = inventoryPaths(`# no routes\n`);

    assert.equal(result.paths, undefined);
    assert.equal(result.failure, "no routes table declares a `paths` array");
  });

  it("fails closed naming a routes table that declares no paths (#649)", () => {
    const result = inventoryPaths(
      `[routes.home]\npath = "/"\n` +
        tomlFor(["apps/web/src/app/(app)/page.tsx"]),
    );

    assert.equal(result.failure, "routes.home declares no `paths` array");
  });
});

describe("routeOf (#649)", () => {
  const APP_DIR = "apps/web/src/app";

  it("yields / for the root page (#649)", () => {
    assert.equal(routeOf("apps/web/src/app/(app)/page.tsx", APP_DIR), "/");
    assert.equal(routeOf("apps/web/src/app/page.tsx", APP_DIR), "/");
  });

  it("drops app-router groups from the route (#649)", () => {
    assert.equal(
      routeOf("apps/web/src/app/(app)/activity/page.tsx", APP_DIR),
      "/activity",
    );
    assert.equal(
      routeOf("apps/web/src/app/(app)/(www)/sources/page.tsx", APP_DIR),
      "/sources",
    );
  });

  it("keeps plain and dynamic segments (#649)", () => {
    assert.equal(
      routeOf("apps/web/src/app/settings/page.tsx", APP_DIR),
      "/settings",
    );
    assert.equal(
      routeOf("apps/web/src/app/(app)/sources/[id]/page.tsx", APP_DIR),
      "/sources/[id]",
    );
  });
});

describe("missingPages (#649)", () => {
  it("passes a page the inventory lists (#649)", () => {
    assert.deepEqual(
      missingPages(
        ["apps/web/src/app/(app)/page.tsx"],
        new Set(["apps/web/src/app/(app)/page.tsx"]),
      ),
      [],
    );
  });

  it("names a page the inventory does not list (#649)", () => {
    assert.deepEqual(
      missingPages(
        ["apps/web/src/app/(app)/fixture/page.tsx"],
        new Set(["apps/web/src/app/(app)/page.tsx"]),
      ),
      ["apps/web/src/app/(app)/fixture/page.tsx"],
    );
  });

  it("exempts the mock page even when the inventory omits it (#649)", () => {
    assert.deepEqual(
      missingPages(["apps/web/src/app/mock/page.tsx"], new Set(), [
        "apps/web/src/app/mock/page.tsx",
      ]),
      [],
    );
  });

  it("still requires every page beside the mock page (#649)", () => {
    assert.deepEqual(
      missingPages(
        [
          "apps/web/src/app/mock/page.tsx",
          "apps/web/src/app/(app)/settings/page.tsx",
        ],
        new Set(["apps/web/src/app/(app)/page.tsx"]),
        ["apps/web/src/app/mock/page.tsx"],
      ),
      ["apps/web/src/app/(app)/settings/page.tsx"],
    );
  });
});

describe("pageFiles (#649)", () => {
  it("enumerates every page.tsx under the app directory (#649)", () => {
    const root = mkdtempSync(join(tmpdir(), "browser-inventory-pages-"));

    try {
      const appDir = join(root, "apps/web/src/app");
      writePage(root, "apps/web/src/app/(app)/page.tsx");
      writePage(root, "apps/web/src/app/(app)/activity/page.tsx");
      writePage(root, "apps/web/src/app/mock/page.tsx");
      writeFileSync(
        join(appDir, "(app)/layout.tsx"),
        "export default function Layout() {\n  return null;\n}\n",
      );

      assert.deepEqual([...(pageFiles(appDir) ?? [])].sort(), [
        `${appDir}/(app)/activity/page.tsx`,
        `${appDir}/(app)/page.tsx`,
        `${appDir}/mock/page.tsx`,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("returns null for a directory it cannot read (#649)", () => {
    assert.equal(pageFiles("apps/web/src/app/no-such-directory-649"), null);
  });
});

describe("check-browser-inventory CLI (#649)", () => {
  it("exits 0 and prints nothing when every page is inventoried (#649)", () => {
    const result = runInTree({
      inventory: tomlFor([
        "apps/web/src/app/(app)/page.tsx",
        "apps/web/src/app/(app)/activity/page.tsx",
      ]),
      pages: [
        "apps/web/src/app/(app)/page.tsx",
        "apps/web/src/app/(app)/activity/page.tsx",
        "apps/web/src/app/mock/page.tsx",
      ],
    });

    assert.equal(result.status, 0);
    assert.equal(result.stdout, "");
  });

  it("fails by name and names the row shape for a page with no inventory row (#649)", () => {
    const result = runInTree({
      inventory: tomlFor(["apps/web/src/app/(app)/page.tsx"]),
      pages: [
        "apps/web/src/app/(app)/page.tsx",
        "apps/web/src/app/(app)/fixture-649/page.tsx",
      ],
    });

    assert.equal(result.status, 1);
    assert.match(result.stdout, /^FAIL browser-inventory:\/fixture-649\n/);
    assert.match(
      result.stdout,
      /apps\/web\/src\/app\/\(app\)\/fixture-649\/page\.tsx is not in any \[routes\.<id>\] paths/,
    );
    for (const field of [
      "[routes.<id>]",
      "route id",
      "path",
      "paths",
      "profiles",
      "flows",
    ]) {
      assert.match(
        result.stdout,
        new RegExp(field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
      );
    }
  });

  it("fails for a root page with no inventory row as browser-inventory:/ (#649)", () => {
    const result = runInTree({
      inventory: tomlFor(["apps/web/src/app/(app)/activity/page.tsx"]),
      pages: ["apps/web/src/app/(app)/page.tsx"],
    });

    assert.equal(result.status, 1);
    assert.match(result.stdout, /^FAIL browser-inventory:\/\n/);
  });

  it("does not trip on the mock page absent from the inventory (#649)", () => {
    const result = runInTree({
      inventory: tomlFor(["apps/web/src/app/(app)/page.tsx"]),
      pages: [
        "apps/web/src/app/(app)/page.tsx",
        "apps/web/src/app/mock/page.tsx",
      ],
    });

    assert.equal(result.status, 0);
    assert.equal(result.stdout, "");
  });

  it("fails for a page listed only under alsoWatch (#649)", () => {
    const result = runInTree({
      inventory:
        `alsoWatch = [\n  "apps/web/src/app/(app)/secret/page.tsx",\n]\n` +
        tomlFor(["apps/web/src/app/(app)/page.tsx"]),
      pages: [
        "apps/web/src/app/(app)/page.tsx",
        "apps/web/src/app/(app)/secret/page.tsx",
      ],
    });

    assert.equal(result.status, 1);
    assert.match(result.stdout, /^FAIL browser-inventory:\/secret\n/);
  });

  it("fails closed when the inventory cannot be read (#649)", () => {
    const result = runInTree({
      inventory: null,
      pages: ["apps/web/src/app/(app)/page.tsx"],
    });

    assert.equal(result.status, 1);
    assert.equal(
      result.stdout,
      "FAIL browser-inventory\n" +
        "  apps/web/browser.toml: cannot read apps/web/browser.toml\n",
    );
  });

  it("fails closed when the inventory cannot be parsed (#649)", () => {
    const result = runInTree({
      inventory: `[routes.home]\npaths = [\n`,
      pages: ["apps/web/src/app/(app)/page.tsx"],
    });

    assert.equal(result.status, 1);
    assert.equal(
      result.stdout,
      "FAIL browser-inventory\n" +
        "  apps/web/browser.toml: a `paths` array is never closed\n",
    );
  });

  it("is silent and exits 0 when the project declares no browser target (#649)", () => {
    const result = runInTree({
      config: '[commands]\nverify = "true"\n',
      inventory: null,
      pages: ["apps/web/src/app/(app)/page.tsx"],
    });

    assert.equal(result.status, 0);
    assert.equal(result.stdout, "");
  });

  it("fails closed naming a custom inventory declared by the target (#649)", () => {
    const result = runInTree({
      config: TARGET_CONFIG("apps/admin", "config/routes.toml"),
      inventoryPath: "config/routes.toml",
      inventory: null,
      pages: ["apps/admin/src/app/(app)/dashboard/page.tsx"],
    });

    assert.equal(result.status, 1);
    assert.equal(
      result.stdout,
      "FAIL browser-inventory\n" +
        "  config/routes.toml: cannot read config/routes.toml\n",
    );
  });

  it("fails a page under a declared target root other than apps/web (#649)", () => {
    const result = runInTree({
      config: TARGET_CONFIG("apps/admin", "config/routes.toml"),
      inventoryPath: "config/routes.toml",
      inventory: tomlFor(["apps/admin/src/app/(app)/page.tsx"]),
      pages: [
        "apps/admin/src/app/(app)/page.tsx",
        "apps/admin/src/app/(app)/reports/page.tsx",
      ],
    });

    assert.equal(result.status, 1);
    assert.match(result.stdout, /^FAIL browser-inventory:\/reports\n/);
    assert.match(
      result.stdout,
      /apps\/admin\/src\/app\/\(app\)\/reports\/page\.tsx/,
    );
  });
});
