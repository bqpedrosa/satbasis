#!/usr/bin/env node
/**
 * The route-inventory completeness gate the shipped verify runner wires into
 * `scripts/factory-verify.sh` (ADR-0333 §5): every app-router `page.tsx`
 * under each declared `[[browser.targets]]` target's `src/app` directory
 * must appear in some inventory route's `paths` in the inventory the target
 * declares, so a new route cannot land without an inventory row. Prints
 * nothing and exits 0 when every page is inventoried; otherwise prints one
 * `FAIL browser-inventory:<route>` per missing page — `<route>` is the
 * page's URL path, with app-router groups such as `(app)` not part of it —
 * with the row shape to add, and exits 1. An inventory it cannot read or
 * parse fails closed as the single signature `FAIL browser-inventory`
 * rather than passing on an empty comparison.
 *
 * Every path is derived from the target's declared root and inventory in
 * `factory.toml`; the app-router convention is `<root>/src/app`, and the
 * test-scaffolding mock page there is exempt.
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CONFIG_PATH = "factory.toml";
const TARGETS_HEADER = /^\s*\[\[\s*browser\.targets\s*\]\]\s*(?:#.*)?$/;
const TARGET_KEY = /^([A-Za-z0-9_-]+)\s*=\s*(.*)$/;
const DOUBLE_QUOTED = /^"((?:[^"\\]|\\.)*)"(?:\s*#.*)?$/;
const SINGLE_QUOTED = /^'([^']*)'(?:\s*#.*)?$/;
const PAGE_FILE = "page.tsx";
const SECTION = /^\[\s*([^\]]+?)\s*\]\s*(?:#.*)?$/;
const PATHS_KEY = /^\s*paths\s*=\s*\[/;

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

/** One TOML string value, or null when the line carries something else. */
const tomlString = (raw) => {
  const text = raw.trim();
  const double = DOUBLE_QUOTED.exec(text);

  if (double !== null) {
    try {
      return JSON.parse(`"${double[1]}"`);
    } catch {
      return double[1].replace(/\\(["\\])/g, "$1");
    }
  }

  const single = SINGLE_QUOTED.exec(text);
  return single === null ? null : single[1];
};

/**
 * The `[[browser.targets]]` tables' declared `id`, `root` and `inventory`,
 * or a failure naming what could not be read. A project declaring no target
 * yields an empty list, which the gate treats as silence.
 */
export const browserTargets = (source) => {
  const targets = [];
  let current = null;

  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (trimmed.startsWith("[")) {
      if (TARGETS_HEADER.test(line)) {
        current = { id: "", root: "", inventory: "" };
        targets.push(current);
      } else {
        current = null;
      }
      continue;
    }

    if (current === null) continue;

    const key = TARGET_KEY.exec(trimmed);

    if (key === null) continue;

    const name = key[1];

    if (name !== "id" && name !== "root" && name !== "inventory") continue;

    const value = tomlString(key[2]);

    if (value === null) {
      return {
        failure: `browser target \`${name}\` is not a string`,
      };
    }

    current[name] = value;
  }

  return { targets };
};

/**
 * The string elements of one TOML array body (the text between its
 * brackets), or null when anything but strings, commas, whitespace and
 * comments stands between them.
 */
const arrayStrings = (body) => {
  const strings = [];
  let index = 0;

  while (index < body.length) {
    const char = body[index];

    if (char === "#") {
      const end = body.indexOf("\n", index);
      index = end === -1 ? body.length : end + 1;
    } else if (char === '"' || char === "'") {
      const quote = char;
      let value = "";
      index += 1;

      while (index < body.length && body[index] !== quote) {
        if (quote === '"' && body[index] === "\\" && index + 1 < body.length) {
          value += body[index + 1];
          index += 2;
        } else {
          value += body[index];
          index += 1;
        }
      }

      if (index >= body.length) {
        return null;
      }

      strings.push(value);
      index += 1;
    } else if (char === "," || /\s/.test(char)) {
      index += 1;
    } else {
      return null;
    }
  }

  return strings;
};

/** The index one past the `]` closing the array opened at `start`, or -1. */
const arrayEnd = (source, start) => {
  let quote = null;

  for (let index = start; index < source.length; index += 1) {
    const char = source[index];

    if (quote !== null) {
      if (quote === '"' && char === "\\") {
        index += 1;
      } else if (char === quote) {
        quote = null;
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "#") {
      const end = source.indexOf("\n", index);
      if (end === -1) {
        return -1;
      }
      index = end;
    } else if (char === "]") {
      return index;
    }
  }

  return -1;
};

/**
 * Every `paths` element of every `[routes.<name>]` table in the inventory,
 * or a failure naming why the file could not be read as one.
 */
export const inventoryPaths = (source) => {
  const paths = new Set();
  const sectionsWithoutPaths = [];
  let inRoute = false;
  let routeName = "";
  let routeHasPaths = true;
  let offset = 0;

  for (const line of source.split("\n")) {
    const section = SECTION.exec(line);

    if (section !== null) {
      if (inRoute && !routeHasPaths) {
        sectionsWithoutPaths.push(routeName);
      }
      inRoute = section[1].startsWith("routes.");
      routeName = section[1];
      routeHasPaths = false;
    } else if (inRoute) {
      const key = PATHS_KEY.exec(line);

      if (key !== null) {
        const open = offset + key[0].length - 1;
        const close = arrayEnd(source, open);

        if (close === -1) {
          return { failure: "a `paths` array is never closed" };
        }

        const strings = arrayStrings(source.slice(open + 1, close));

        if (strings === null) {
          return {
            failure: "a `paths` array holds something that is not a string",
          };
        }

        for (const path of strings) {
          paths.add(path);
        }
        routeHasPaths = true;
      }
    }

    offset += line.length + 1;
  }

  if (inRoute && !routeHasPaths) {
    sectionsWithoutPaths.push(routeName);
  }

  if (sectionsWithoutPaths.length > 0) {
    return {
      failure: `${sectionsWithoutPaths.join(", ")} declares no \`paths\` array`,
    };
  }

  if (paths.size === 0) {
    return { failure: "no routes table declares a `paths` array" };
  }

  return { paths };
};

export const pageFiles = (dir) => {
  let entries;

  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }

  const pages = [];

  for (const entry of [...entries].sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const path = `${dir}/${entry.name}`;

    if (entry.isDirectory()) {
      const nested = pageFiles(path);

      if (nested === null) {
        return null;
      }

      pages.push(...nested);
    } else if (entry.name === PAGE_FILE) {
      pages.push(path);
    }
  }

  return pages;
};

/** A page's URL path: its folder under the app dir, route groups dropped. */
export const routeOf = (page, appDir) => {
  const segments = page
    .slice(appDir.length + 1)
    .split("/")
    .slice(0, -1)
    .filter((segment) => !(segment.startsWith("(") && segment.endsWith(")")));

  return segments.length === 0 ? "/" : `/${segments.join("/")}`;
};

/** The pages neither exempt nor inventoried, in the order given. */
export const missingPages = (pages, inventoried, exemptPages = []) =>
  pages.filter((page) => !exemptPages.includes(page) && !inventoried.has(page));

/** A declared target root as a repository-relative prefix, or "" for the root itself. */
const rootPrefix = (root) => {
  const trimmed = root
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/\/+$/, "");

  return trimmed === "." ? "" : trimmed;
};

const failClosed = (reasons) => {
  process.stdout.write("FAIL browser-inventory\n");
  for (const reason of reasons) {
    process.stdout.write(`  ${reason}\n`);
  }
  process.exitCode = 1;
};

const main = () => {
  const config = read(CONFIG_PATH);

  if (config === null) {
    failClosed([`${CONFIG_PATH}: cannot read ${CONFIG_PATH}`]);
    return;
  }

  const parsed = browserTargets(config);

  if (parsed.failure !== undefined) {
    failClosed([`${CONFIG_PATH}: ${parsed.failure}`]);
    return;
  }

  if (parsed.targets.length === 0) return;

  const reasons = [];
  const missing = [];

  for (const [index, target] of parsed.targets.entries()) {
    const label =
      target.id === ""
        ? `browser target ${index + 1}`
        : `browser target ${target.id}`;

    if (target.root === "") {
      reasons.push(`${CONFIG_PATH}: ${label} declares no \`root\``);
      continue;
    }

    if (target.inventory === "") {
      reasons.push(`${CONFIG_PATH}: ${label} declares no \`inventory\``);
      continue;
    }

    const source = read(target.inventory);

    if (source === null) {
      reasons.push(`${target.inventory}: cannot read ${target.inventory}`);
      continue;
    }

    const inventory = inventoryPaths(source);

    if (inventory.failure !== undefined) {
      reasons.push(`${target.inventory}: ${inventory.failure}`);
      continue;
    }

    const prefix = rootPrefix(target.root);
    const appDir = prefix === "" ? "src/app" : `${prefix}/src/app`;
    const pages = pageFiles(appDir);

    if (pages === null) {
      reasons.push(`${appDir}: cannot read ${appDir}`);
      continue;
    }

    const exempt = [`${appDir}/mock/${PAGE_FILE}`];

    for (const page of missingPages(pages, inventory.paths, exempt)) {
      missing.push({
        page,
        route: routeOf(page, appDir),
        inventory: target.inventory,
      });
    }
  }

  if (reasons.length > 0) {
    failClosed(reasons);
    return;
  }

  for (const one of missing) {
    process.stdout.write(`FAIL browser-inventory:${one.route}\n`);
    process.stdout.write(
      `  ${one.page} is not in any [routes.<id>] paths in ${one.inventory}\n`,
    );
    process.stdout.write(
      `  add a [routes.<id>] row (route id, path = "${one.route}", paths = ["${one.page}"], profiles = ["desktop"], flows = []) to ${one.inventory}\n`,
    );
  }

  process.exitCode = missing.length === 0 ? 0 : 1;
};

const invoked =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invoked) {
  main();
}
