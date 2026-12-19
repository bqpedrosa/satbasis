#!/usr/bin/env node
/**
 * The one definition of a lint-only change, consumed by both verification
 * paths: `scripts/factory-verify.sh` and `.github/workflows/ci.yml`.
 *
 * A change is lint-only when the changed-path list is non-empty and every
 * path in it is either markdown (ends `.md`) or the root `factory.toml`.
 * Anything else — a source file, a JSON catalogue, a lockfile, a workflow, a
 * script, another `.toml` file — is not lint-only, and neither is an empty
 * or undeterminable list: when the changed set cannot be read, the caller
 * runs the full verification sequence exactly as it would for source. The
 * classification is fail-safe toward running gates, never toward skipping
 * them (docs/agents/adr/0032).
 *
 * The CLI takes the paths as arguments when any are given, and otherwise as
 * newline-separated stdin, so the shell verify and the workflow both pipe a
 * `git diff --name-only` listing into it. It prints nothing and exits 0 when
 * the change is lint-only, 1 otherwise; the exit code is the whole verdict.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Whether every changed path is markdown or the root `factory.toml`. An empty
 * list, a missing list and a list holding any other path are all not
 * lint-only.
 */
export const isLintOnlyChange = (paths) => {
  if (!Array.isArray(paths)) {
    return false;
  }

  const changed = paths
    .map((path) => String(path).trim())
    .filter((path) => path.length > 0);

  return (
    changed.length > 0 &&
    changed.every((path) => path.endsWith(".md") || path === "factory.toml")
  );
};

const main = () => {
  const argv = process.argv.slice(2);
  const paths = argv.length > 0 ? argv : readFileSync(0, "utf8").split(/\r?\n/);

  process.exitCode = isLintOnlyChange(paths) ? 0 : 1;
};

const invoked =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invoked) {
  main();
}
