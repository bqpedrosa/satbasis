#!/usr/bin/env node
// Enforces the single response envelope CONTRIBUTING.md §4.7 states, so a
// second `ApiResponse` family fails `pnpm lint` instead of arriving as a review
// finding. It reads declarations only, because the package's own barrels hand
// both out — `apps/api/src/index.ts` and `apps/api/src/lib/index.ts` re-export
// the types and the helpers, which §4.7 requires — so an import and a
// `export … from` are what a legitimate use looks like and never a violation.
//
// What it does not catch is a helper that builds the same shape under another
// name (`okResponse`, or an `{ success: true, data }` literal written inline),
// a declaration whose keyword and name are split across lines, and a package
// outside `apps/*/src` and `packages/*/src`. Those stay the review's, which is
// also why the walk is the whole tree rather than the diff.
//
// A declaration is read at column zero, where a module-level one sits. That is
// what keeps `  type ApiResponse,` inside an `export { … } from` list — the
// shape both barrels use to hand the envelope out — from reading as a second
// declaration, which is the false positive worth missing one for. An indented
// one inside a namespace is the miss that buys it.
//
//   node scripts/check-response-envelope.mjs [root ...]

import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

const ROOT = process.cwd();
const WORKSPACES = ["apps", "packages"];
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts"];

// The one module that declares the envelope. A resolved path, so a workspace of
// another name beside `apps` cannot reach it by spelling the same relative path.
const ENVELOPE = "apps/api/src/lib/api-response.ts";
const ENVELOPE_PATH = resolve(ROOT, ENVELOPE);

// A name in the envelope's family: `ApiResponse`, `ApiResponseSuccess`,
// `ApiResponseError`, and anything else opening the same way, because §4.7's
// rule is "do not declare a second envelope" rather than "these three names".
const TYPE_DECLARATION =
  /^(?:export\s+)?(?:type|interface)\s+(ApiResponse\w*)\b/;
const HELPER_DECLARATION =
  /^(?:export\s+)?(?:async\s+)?(?:function|const|let|var)\s+(apiResponse(?:Success|Error))\b/;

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

// Every workspace's source root, and not `apps/web/src` alone: §4.7 binds a
// declaration wherever the tree keeps one.
const discoveredRoots = () =>
  WORKSPACES.flatMap((workspace) => {
    const workspaceDir = join(ROOT, workspace);

    if (!isDirectory(workspaceDir)) {
      return [];
    }

    return readdirSync(workspaceDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(workspaceDir, entry.name, "src"))
      .filter(isDirectory);
  });

const roots =
  process.argv.length > 2
    ? process.argv.slice(2).map((root) => resolve(root))
    : discoveredRoots();

const violations = [];
const files = roots.flatMap((root) => (isDirectory(root) ? walk(root) : []));

for (const file of files) {
  if (resolve(file) === ENVELOPE_PATH) {
    continue;
  }

  const source = read(file);

  if (source === null) {
    continue;
  }

  for (const line of source.split("\n")) {
    const match = TYPE_DECLARATION.exec(line) ?? HELPER_DECLARATION.exec(line);

    if (match === null) {
      continue;
    }

    violations.push({ file, name: match[1] });
  }
}

if (violations.length > 0) {
  for (const violation of violations) {
    const file = toPosix(relative(ROOT, violation.file));

    process.stderr.write(
      `::error::§4.7 ${file} declares ${violation.name}; the envelope is declared in ${ENVELOPE} and used by importing it from @satbasis/api\n`,
    );
  }

  process.stderr.write(
    `\nresponse-envelope: ${violations.length} violation(s)\n`,
  );
  process.exit(1);
}

process.stdout.write(
  `response-envelope: checked ${files.length} file(s), no second envelope\n`,
);
