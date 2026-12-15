#!/usr/bin/env node
/**
 * The browser-inventory gate `scripts/factory-verify.sh` runs: every
 * `page.tsx` under `apps/web/src/app` must appear in some inventory route's
 * `paths` in `apps/web/browser.toml`, so a new route cannot land without an
 * inventory row. Prints nothing and exits 0 when every page is inventoried;
 * otherwise prints one `FAIL browser-inventory:<route>` per missing page —
 * `<route>` is the page's URL path, with app-router groups such as `(app)`
 * not part of it — and exits 1. A TOML it cannot read or parse fails closed
 * as the single signature `FAIL browser-inventory` rather than passing on
 * an empty comparison.
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = "apps/web/src/app";
const INVENTORY_PATH = "apps/web/browser.toml";
const PAGE_FILE = "page.tsx";
const SECTION = /^\[\s*([^\]]+?)\s*\]\s*(?:#.*)?$/;
const PATHS_KEY = /^\s*paths\s*=\s*\[/;

// The mock page is test scaffolding, deliberately absent from the inventory
// (browser.toml's header says so), so it never trips this gate and is never
// forced into the inventory. Every other page.tsx is required.
const EXEMPT_PAGES = ["apps/web/src/app/mock/page.tsx"];

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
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
export const routeOf = (page) => {
  const segments = page
    .slice(APP_DIR.length + 1)
    .split("/")
    .slice(0, -1)
    .filter((segment) => !(segment.startsWith("(") && segment.endsWith(")")));

  return segments.length === 0 ? "/" : `/${segments.join("/")}`;
};

/** The pages neither exempt nor inventoried, in the order given. */
export const missingPages = (pages, inventoried) =>
  pages.filter(
    (page) => !EXEMPT_PAGES.includes(page) && !inventoried.has(page),
  );

const failClosed = (reason) => {
  process.stdout.write("FAIL browser-inventory\n");
  process.stdout.write(`  ${INVENTORY_PATH}: ${reason}\n`);
  process.exitCode = 1;
};

const main = () => {
  const source = read(INVENTORY_PATH);

  if (source === null) {
    failClosed(`cannot read ${INVENTORY_PATH}`);
  } else {
    const inventory = inventoryPaths(source);

    if (inventory.failure !== undefined) {
      failClosed(inventory.failure);
    } else {
      const pages = pageFiles(APP_DIR);

      if (pages === null) {
        failClosed(`cannot read ${APP_DIR}`);
      } else {
        const missing = missingPages(pages, inventory.paths);

        for (const page of missing) {
          process.stdout.write(`FAIL browser-inventory:${routeOf(page)}\n`);
        }

        process.exitCode = missing.length === 0 ? 0 : 1;
      }
    }
  }
};

const invoked =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invoked) {
  main();
}
