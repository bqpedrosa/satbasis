#!/usr/bin/env node
// Enforces the import-shape rules CONTRIBUTING.md states, so they are caught by
// `pnpm lint` before a reviewer has to point them out.
//
// §4.8  a barrel must not re-export a "use client" module, and production
//       code takes symbols from the barrel (own path only for "use client")
// §8.3.2 production code must not import from @/mocks
// §8.4  a test must take a barrel-exposed symbol from the barrel, and production
//       code must not import a test helper
// §5.2  an apps/web module takes only types from @satbasis/api, and no walked
//       file reaches across an app boundary with a relative apps/ path
//
// The vendored components/ui primitives and the mock setup are exempt from the
// production barrel-path and @/mocks rules where the code exempts them; the
// mock allowlist and the sibling-leaf allowlist name the individual exceptions.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { isBuiltin } from "node:module";
import {
  basename,
  dirname,
  extname,
  join,
  relative,
  resolve,
  sep,
} from "node:path";

const WEB_SRC = resolve("apps/web/src");
// §4.8 binds production code in every workspace, so the bare invocation
// `pnpm lint` uses walks the API's source and scripts beside the web root.
const WALK_ROOTS = ["apps/web/src", "apps/api/src", "apps/api/scripts"];
const roots =
  process.argv.length > 2
    ? process.argv.slice(2).map((root) => resolve(root))
    : WALK_ROOTS.map((root) => resolve(root));
const ROOT = process.cwd();

const SOURCE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
];

const CLIENT_DIRECTIVE = /^\s*["']use client["']\s*;?\s*$/;
const FROM_CLAUSE =
  /(?:^|\n)\s*(import|export)\b([\s\S]*?)\bfrom\s*["']([^"']+)["']/g;
const SIDE_EFFECT_IMPORT = /(?:^|\n)\s*import\s*["']([^"']+)["']/g;
const DYNAMIC_IMPORT = /\bimport\(\s*["']([^"']+)["']\s*\)/g;
const CROSS_APP = /(\.\.\/)+apps\//;

// The one place allowed to know about the mock worker: the composition root.
const MOCK_ALLOWLIST = new Set(["apps/web/src/components/mock-provider.tsx"]);

// The Dexie singleton takes env from its sibling leaf: through the @/lib
// barrel it would load the whole barrel into the db module.
const SIBLING_LEAF_ALLOWLIST = new Set([
  "apps/web/src/lib/db/client.ts:../env",
]);

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

const isFile = (file) => {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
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

const stripComments = (source) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

const clausesOf = (source) => {
  const text = stripComments(source);
  const clauses = [];

  for (const match of text.matchAll(FROM_CLAUSE)) {
    clauses.push({
      keyword: match[1],
      clause: match[2],
      specifier: match[3],
    });
  }

  for (const match of text.matchAll(SIDE_EFFECT_IMPORT)) {
    clauses.push({ keyword: "import", clause: "", specifier: match[1] });
  }

  for (const match of text.matchAll(DYNAMIC_IMPORT)) {
    clauses.push({ keyword: "import", clause: "", specifier: match[1] });
  }

  return clauses;
};

const resolveSpecifier = (fromFile, specifier) => {
  let base;

  if (specifier.startsWith("@/")) {
    base = join(WEB_SRC, specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    base = resolve(dirname(fromFile), specifier);
  } else {
    return null;
  }

  if (isFile(base)) {
    return base;
  }

  for (const extension of SOURCE_EXTENSIONS) {
    if (isFile(base + extension)) {
      return base + extension;
    }
  }

  for (const extension of SOURCE_EXTENSIONS) {
    const index = join(base, `index${extension}`);

    if (isFile(index)) {
      return index;
    }
  }

  return null;
};

const isIndex = (file) => /(^|[\\/])index\.[cm]?[jt]sx?$/.test(file);
const isTest = (file) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(file);

const TEST_DIRECTORY = /(^|\/)test\//;

const inTestDirectory = (file) =>
  TEST_DIRECTORY.test(toPosix(relative(ROOT, file)));

// A test helper lives under a test/ directory and is imported by tests alone.
// The specifier is matched as written and as resolved, so `../test/x` and
// `@/test/x` are both seen and `../fixtures/x` never is.
const reachesTestHelpers = (file, specifier) => {
  if (TEST_DIRECTORY.test(specifier)) {
    return true;
  }

  const target = resolveSpecifier(file, specifier);

  return (
    target !== null && TEST_DIRECTORY.test(toPosix(relative(ROOT, target)))
  );
};

const isClientModule = (file) => {
  const source = read(file);

  if (source === null) {
    return false;
  }

  const firstLine = source.split("\n").find((line) => line.trim() !== "") ?? "";

  return CLIENT_DIRECTIVE.test(firstLine);
};

const namesFromClause = (clause) => {
  const inner = clause.match(/\{([\s\S]*?)\}/);

  if (!inner) {
    return [];
  }

  return inner[1]
    .split(",")
    .map((part) =>
      part
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/)[0]
        .trim(),
    )
    .filter((name) => name !== "");
};

const barrelNames = (barrelFile) => {
  const source = read(barrelFile);
  const names = new Set();

  if (source === null) {
    return names;
  }

  for (const { clause, specifier } of clausesOf(source)) {
    if (!specifier.startsWith(".") && !specifier.startsWith("@/")) {
      continue;
    }

    for (const name of namesFromClause(clause)) {
      names.add(name);
    }
  }

  return names;
};

const barrelAlias = (barrel, file) => {
  if (!barrel.startsWith(`${WEB_SRC}${sep}`)) {
    const specifier = toPosix(relative(dirname(file), dirname(barrel)));

    if (specifier === "" || specifier === ".") {
      return ".";
    }

    return specifier.startsWith(".") ? specifier : `./${specifier}`;
  }

  const directory = toPosix(relative(WEB_SRC, dirname(barrel)));

  return directory === "" ? "@" : `@/${directory}`;
};

const violations = [];
const report = (rule, file, message) =>
  violations.push({ rule, file: toPosix(relative(ROOT, file)), message });

const reportTestHelperImports = (file, source) => {
  for (const { specifier } of clausesOf(source)) {
    if (!reachesTestHelpers(file, specifier)) {
      continue;
    }

    report(
      "§8.4",
      file,
      `imports ${specifier}; production code does not reach into the test tree`,
    );
  }
};

// A clause is type-only when it opens with `type`, which is the syntax fact and
// not a reading of the types: `import type { … }` and
// `export type { … } from "@satbasis/api"` pass, and a clause that instead
// spells its specifiers `{ type X }` does not.
const isTypeOnly = (clause) => /^\s*type\b/.test(clause);

// §5.2's two halves. The api rule binds apps/web, where the semgrep rule it
// replaces bound it; the traversal rule binds every root this walk reads.
//
// The roots it does not read are the gap, written rather than implied: a
// relative `apps/` import under `apps/web/playwright`, under `apps/*` outside
// `src` and `scripts`, under any package other than `packages/core/src`
// (§5.1's own pass, which refuses the same traversal), or at the repository
// root is not seen. A path that reaches `apps/` without spelling it — a `..`
// chain that wanders through another directory, a symlink — is not seen
// anywhere, because the specifier is read as written.
const reportWorkspaceImports = (file, source, inWeb) => {
  for (const { keyword, clause, specifier } of clausesOf(source)) {
    if (CROSS_APP.test(specifier)) {
      report(
        "§5.2",
        file,
        `imports ${specifier}; reach another app through its workspace package name`,
      );

      continue;
    }

    if (!inWeb || specifier !== "@satbasis/api" || isTypeOnly(clause)) {
      continue;
    }

    report(
      "§5.2",
      file,
      `${keyword === "export" ? "re-exports" : "imports"} a runtime value from ${specifier}; cross-app imports are type-only, so write \`import type\``,
    );
  }
};

const files = roots.flatMap((root) => walk(root));

for (const file of files) {
  const source = read(file);

  if (source === null) {
    continue;
  }

  const relativeFile = toPosix(relative(ROOT, file));
  const inMocks = relativeFile.startsWith("apps/web/src/mocks/");
  const inVendoredUi = relativeFile.startsWith("apps/web/src/components/ui/");

  if (isIndex(file)) {
    for (const { specifier } of clausesOf(source)) {
      const target = resolveSpecifier(file, specifier);

      if (target !== null && isClientModule(target)) {
        report(
          "§4.8",
          file,
          `re-exports the "use client" module ${toPosix(relative(ROOT, target))}`,
        );
      }
    }
  }

  if (!inMocks && !isTest(file) && !MOCK_ALLOWLIST.has(relativeFile)) {
    for (const { specifier } of clausesOf(source)) {
      if (specifier === "@/mocks" || specifier.startsWith("@/mocks/")) {
        report("§8.3.2", file, `imports ${specifier} from production code`);
      }
    }
  }

  reportWorkspaceImports(file, source, relativeFile.startsWith("apps/web/"));

  if (!isTest(file) && !inTestDirectory(file)) {
    reportTestHelperImports(file, source);
  }

  if (isTest(file)) {
    const subject = basename(file).replace(/\.(test|spec)\.[cm]?[jt]sx?$/, "");

    for (const { keyword, clause, specifier } of clausesOf(source)) {
      if (keyword !== "import") {
        continue;
      }

      const isAlias = specifier.startsWith("@/");
      const isRelative = specifier.startsWith(".");

      if (!isAlias && !isRelative) {
        continue;
      }

      const target = resolveSpecifier(file, specifier);

      if (target === null || isIndex(target)) {
        continue;
      }

      if (
        isRelative &&
        basename(target).replace(/\.[cm]?[jt]sx?$/, "") === subject
      ) {
        continue;
      }

      const barrel = join(dirname(target), "index.ts");

      if (!isFile(barrel)) {
        continue;
      }

      const exported = barrelNames(barrel);

      for (const name of namesFromClause(clause)) {
        if (exported.has(name)) {
          report(
            "§8.4",
            file,
            `takes ${name} from ${specifier} instead of the barrel ${barrelAlias(barrel, file)}`,
          );
        }
      }
    }
  }

  if (!isTest(file) && !inMocks && !inVendoredUi) {
    for (const { clause, specifier } of clausesOf(source)) {
      const isAlias = specifier.startsWith("@/");
      const leavesDirectory = specifier.startsWith("..");

      if (!isAlias && !leavesDirectory) {
        continue;
      }

      if (SIBLING_LEAF_ALLOWLIST.has(`${relativeFile}:${specifier}`)) {
        continue;
      }

      const target = resolveSpecifier(file, specifier);

      if (target === null || isIndex(target) || isClientModule(target)) {
        continue;
      }

      const barrel = join(dirname(target), "index.ts");

      if (!isFile(barrel)) {
        continue;
      }

      const names = namesFromClause(clause);

      const subject = names.length > 0 ? names.join(", ") : "this module";

      report(
        "§4.8",
        file,
        `imports ${subject} from ${specifier}; production code takes it from the barrel ${barrelAlias(barrel, file)}`,
      );
    }
  }
}

// §5.1 packages/core stays pure: no apps/*, no dexie, no Node or browser
// built-in modules. Libraries are allowed.
const CORE_SRC = resolve("packages/core/src");
const APPS_ROOT = resolve("apps");
const CORE_FORBIDDEN = [
  /^apps\//,
  /^@satbasis\/(?!core$)/,
  /^dexie(\/|$)/,
  /^(node|bun|deno):/,
];

const isForbiddenCoreSpecifier = (specifier) =>
  isBuiltin(specifier) ||
  CORE_FORBIDDEN.some((pattern) => pattern.test(specifier));

const reachesApps = (fromFile, specifier) => {
  if (!specifier.startsWith(".")) {
    return false;
  }

  const target = resolve(dirname(fromFile), specifier);

  return target === APPS_ROOT || target.startsWith(APPS_ROOT + sep);
};

if (isDirectory(CORE_SRC)) {
  for (const file of walk(CORE_SRC)) {
    const relativeCore = toPosix(relative(CORE_SRC, file));

    if (isTest(file) || relativeCore.startsWith("test/")) {
      continue;
    }

    const source = read(file);

    if (source === null) {
      continue;
    }

    for (const { specifier } of clausesOf(source)) {
      if (
        !isForbiddenCoreSpecifier(specifier) &&
        !reachesApps(file, specifier)
      ) {
        continue;
      }

      report(
        "§5.1",
        file,
        `imports ${specifier}; packages/core must not reach apps, dexie or a platform built-in`,
      );
    }

    reportTestHelperImports(file, source);
  }
}

if (violations.length > 0) {
  for (const violation of violations) {
    process.stderr.write(
      `boundaries: ${violation.rule} ${violation.file}\n  ${violation.message}\n`,
    );
  }

  process.stderr.write(`\nboundaries: ${violations.length} violation(s)\n`);
  process.exit(1);
}

process.stdout.write(
  `boundaries: checked ${files.length} file(s), no violations\n`,
);
