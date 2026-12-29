#!/usr/bin/env node
// Enforces the settle rule CONTRIBUTING.md §8.4 states: every navigation in
// apps/web/playwright goes through the helper in apps/web/playwright/settle.ts,
// which resolves once the loaded document has left the state it publishes while
// booting. A raw page.goto() or page.reload() is issued into a document nobody
// has waited for — the recorded mechanism of the red notes under
// apps/web/playwright/evidence/ — so this refuses one by name, except in the two
// files whose own subject is the navigation: the helper itself, and csp.spec.ts,
// whose cases claim response headers and load a document the app does not own.
//
// It reads `goto` and `reload` only, blanks comments before it looks (so a call
// a comment names is not read, and a `//` inside a URL is not taken for one),
// and judges nothing about whether the state a case waits on is the right one.
// `pnpm test:scripts` pins the shapes it accepts and rejects, and
// `pnpm check:navigations` runs it alone.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

const DEFAULT_ROOTS = ["apps/web/playwright"];
const ROOTS = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_ROOTS;
const SOURCE_EXTENSIONS = [".ts"];
const NAVIGATION = /\bpage\s*\.\s*(?:goto|reload)\s*\(/g;
const CALL = /\b(goto|reload)\b/;
const ALLOWED = new Set([
  "apps/web/playwright/settle.ts",
  "apps/web/playwright/csp.spec.ts",
]);

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

const isDirectory = (dir) => {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
};

const walk = (dir) => {
  const files = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) {
      continue;
    }

    const full = join(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...walk(full));
    } else if (SOURCE_EXTENSIONS.includes(extname(entry.name))) {
      files.push(full);
    }
  }

  return files;
};

const toPosix = (file) => file.split(sep).join("/");

// Blanks comments while keeping every offset, so a call named in a comment is
// not read and a `//` inside a string is not taken for one.
const withoutComments = (source) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "))
    .replace(
      /(^|[^:])\/\/[^\n]*/g,
      (match, prefix) => prefix + " ".repeat(match.length - prefix.length),
    );

const violations = [];
const files = ROOTS.flatMap((root) =>
  isDirectory(root) ? walk(resolve(root)) : [],
);

for (const file of files) {
  const name = toPosix(relative(process.cwd(), file));

  if (ALLOWED.has(name)) {
    continue;
  }

  const source = read(file);

  if (source === null) {
    continue;
  }

  const text = withoutComments(source);

  for (const match of text.matchAll(NAVIGATION)) {
    const line = text.slice(0, match.index).split("\n").length;
    const call = match[0].match(CALL)?.[1];

    violations.push({ file: name, line, call: `page.${call}` });
  }
}

if (violations.length > 0) {
  for (const violation of violations) {
    process.stderr.write(
      `navigations: ${violation.file}:${violation.line} issues ${violation.call}; use the settle helper (§8.4)\n`,
    );
  }

  process.stderr.write(`\nnavigations: ${violations.length} violation(s)\n`);
  process.exit(1);
}

process.stdout.write(
  `navigations: checked ${files.length} file(s), every navigation goes through the settle helper\n`,
);
