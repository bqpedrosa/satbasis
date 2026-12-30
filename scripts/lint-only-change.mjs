#!/usr/bin/env node
/**
 * The one definition of a lint-only change, consumed by
 * `scripts/factory-verify.sh` and `.github/workflows/ci.yml`: a non-empty
 * changed-path list whose every path is markdown or the root `factory.toml`.
 * Anything else, and an empty or undeterminable list, is not lint-only so the
 * caller runs the full sequence (ADR-0032). CLI reads arguments or stdin and
 * prints nothing: exit 0 is lint-only, 1 otherwise. Pinned by
 * scripts/lint-only-change.test.mjs.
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
