import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  inventoryPaths,
  missingPages,
  pageFiles,
  routeOf,
} from "./check-browser-inventory.mjs";

const SCRIPT = fileURLToPath(
  new URL("./check-browser-inventory.mjs", import.meta.url),
);

const tomlFor = (paths) =>
  `[routes.page]\npaths = [\n${paths.map((path) => `  "${path}",\n`).join("")}]\n`;

const writePage = (root, page) => {
  const file = join(root, page);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "export default function Page() {\n  return null;\n}\n");
};

const runInTree = ({ inventory, pages }) => {
  const root = mkdtempSync(join(tmpdir(), "browser-inventory-"));

  try {
    mkdirSync(join(root, "apps/web/src/app"), { recursive: true });

    if (inventory !== null) {
      writeFileSync(join(root, "apps/web/browser.toml"), inventory);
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

describe("inventoryPaths", () => {
  it("collects the paths of every routes table", () => {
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

  it("does not count a page listed only under alsoWatch", () => {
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

  it("fails closed when a paths array is never closed", () => {
    const result = inventoryPaths(
      `[routes.home]\npaths = [\n  "apps/web/src/app/(app)/page.tsx",\n`,
    );

    assert.equal(result.paths, undefined);
    assert.equal(result.failure, "a `paths` array is never closed");
  });

  it("fails closed when a paths array holds a non-string", () => {
    const result = inventoryPaths(`[routes.home]\npaths = [42]\n`);

    assert.equal(result.paths, undefined);
    assert.equal(
      result.failure,
      "a `paths` array holds something that is not a string",
    );
  });

  it("fails closed when no routes table declares paths", () => {
    const result = inventoryPaths(`alsoWatch = ["apps/web/browser.toml"]\n`);

    assert.equal(result.paths, undefined);
    assert.equal(result.failure, "no routes table declares a `paths` array");
  });

  it("fails closed naming a routes table that declares no paths", () => {
    const result = inventoryPaths(
      `[routes.home]\npath = "/"\n` +
        tomlFor(["apps/web/src/app/(app)/page.tsx"]),
    );

    assert.equal(result.failure, "routes.home declares no `paths` array");
  });
});

describe("routeOf", () => {
  it("yields / for the root page", () => {
    assert.equal(routeOf("apps/web/src/app/(app)/page.tsx"), "/");
    assert.equal(routeOf("apps/web/src/app/page.tsx"), "/");
  });

  it("drops app-router groups from the route", () => {
    assert.equal(
      routeOf("apps/web/src/app/(app)/activity/page.tsx"),
      "/activity",
    );
    assert.equal(
      routeOf("apps/web/src/app/(app)/(www)/sources/page.tsx"),
      "/sources",
    );
  });

  it("keeps plain and dynamic segments", () => {
    assert.equal(routeOf("apps/web/src/app/settings/page.tsx"), "/settings");
    assert.equal(
      routeOf("apps/web/src/app/(app)/sources/[id]/page.tsx"),
      "/sources/[id]",
    );
  });
});

describe("missingPages", () => {
  it("passes a page the inventory lists", () => {
    assert.deepEqual(
      missingPages(
        ["apps/web/src/app/(app)/page.tsx"],
        new Set(["apps/web/src/app/(app)/page.tsx"]),
      ),
      [],
    );
  });

  it("names a page the inventory does not list", () => {
    assert.deepEqual(
      missingPages(
        ["apps/web/src/app/(app)/fixture/page.tsx"],
        new Set(["apps/web/src/app/(app)/page.tsx"]),
      ),
      ["apps/web/src/app/(app)/fixture/page.tsx"],
    );
  });

  it("exempts the mock page even when the inventory omits it", () => {
    assert.deepEqual(
      missingPages(["apps/web/src/app/mock/page.tsx"], new Set()),
      [],
    );
  });

  it("still requires every page beside the mock page", () => {
    assert.deepEqual(
      missingPages(
        [
          "apps/web/src/app/mock/page.tsx",
          "apps/web/src/app/(app)/settings/page.tsx",
        ],
        new Set(["apps/web/src/app/(app)/page.tsx"]),
      ),
      ["apps/web/src/app/(app)/settings/page.tsx"],
    );
  });
});

describe("pageFiles", () => {
  it("enumerates every page.tsx under the app directory", () => {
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

  it("returns null for a directory it cannot read", () => {
    assert.equal(pageFiles("apps/web/src/app/no-such-directory-661"), null);
  });
});

describe("check-browser-inventory CLI", () => {
  it("exits 0 and prints nothing when every page is inventoried", () => {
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

  it("fails by name for a page with no inventory row", () => {
    const result = runInTree({
      inventory: tomlFor(["apps/web/src/app/(app)/page.tsx"]),
      pages: [
        "apps/web/src/app/(app)/page.tsx",
        "apps/web/src/app/(app)/fixture-661/page.tsx",
      ],
    });

    assert.equal(result.status, 1);
    assert.equal(result.stdout, "FAIL browser-inventory:/fixture-661\n");
  });

  it("fails for a root page with no inventory row as browser-inventory:/", () => {
    const result = runInTree({
      inventory: tomlFor(["apps/web/src/app/(app)/activity/page.tsx"]),
      pages: ["apps/web/src/app/(app)/page.tsx"],
    });

    assert.equal(result.status, 1);
    assert.equal(result.stdout, "FAIL browser-inventory:/\n");
  });

  it("does not trip on the mock page absent from the inventory", () => {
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

  it("fails for a page listed only under alsoWatch", () => {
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
    assert.equal(result.stdout, "FAIL browser-inventory:/secret\n");
  });

  it("fails closed when the inventory cannot be read", () => {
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

  it("fails closed when the inventory cannot be parsed", () => {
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
});
