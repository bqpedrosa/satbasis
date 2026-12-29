#!/usr/bin/env node
// Enforces the colocated test CONTRIBUTING.md §7.3.3 requires, so a React Query
// hook that ships without one fails `pnpm lint` instead of surfacing as a review
// finding. The check is deliberately narrow: it reads the import that makes a
// module a React Query hook and looks for a sibling test file, and it judges no
// other part of the section (one hook per file, composition) — those are still a
// review's to decide. `pnpm test:scripts` pins it, and `pnpm check:hooks` runs
// it alone.
import { readdirSync, readFileSync, statSync } from "node:fs";
import {
  basename,
  dirname,
  extname,
  join,
  relative,
  resolve,
  sep,
} from "node:path";

const DEFAULT_ROOTS = ["apps", "packages"];
const ROOTS = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_ROOTS;
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts"];
const HOOK_MODULE = /^use-[a-z0-9-]+\.(?:ts|tsx|mts|cts)$/;
const QUERY_IMPORT = /from\s+["']@tanstack\/react-query["']/;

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

// The test a hook module is required to sit beside: same directory, same stem,
// whichever extension the suite uses.
const hasColocatedTest = (file) => {
  const stem = join(dirname(file), basename(file, extname(file)));

  return [".test.ts", ".test.tsx", ".test.mts", ".test.cts"].some((suffix) => {
    try {
      return statSync(`${stem}${suffix}`).isFile();
    } catch {
      return false;
    }
  });
};

const violations = [];
const files = ROOTS.flatMap((root) =>
  isDirectory(root) ? walk(resolve(root)) : [],
);
let hooks = 0;

for (const file of files) {
  if (!HOOK_MODULE.test(basename(file))) {
    continue;
  }

  const source = read(file);

  if (source === null || !QUERY_IMPORT.test(source)) {
    continue;
  }

  hooks += 1;

  if (!hasColocatedTest(file)) {
    violations.push({
      file,
      message: "is a React Query hook with no colocated test",
    });
  }
}

if (violations.length > 0) {
  for (const violation of violations) {
    process.stderr.write(
      `hooks: ${toPosix(relative(process.cwd(), violation.file))} ${violation.message}; add a test beside it (§7.3.3)\n`,
    );
  }

  process.stderr.write(`\nhooks: ${violations.length} violation(s)\n`);
  process.exit(1);
}

process.stdout.write(
  `hooks: checked ${hooks} React Query hook(s), all have a colocated test\n`,
);
