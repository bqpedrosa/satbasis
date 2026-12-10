#!/usr/bin/env node
/**
 * The one definition of a docs-only change, consumed by both verification
 * paths: `scripts/factory-verify.sh` and `.github/workflows/ci.yml`.
 *
 * A change is docs-only when the changed-path list is non-empty and every
 * path in it ends `.md`. Anything else — a source file, a JSON catalogue, a
 * lockfile, a workflow, a script — is not docs-only, and neither is an empty
 * or undeterminable list: when the changed set cannot be read, the caller
 * runs the full verification sequence exactly as it would for source. The
 * classification is fail-safe toward running gates, never toward skipping
 * them (docs/agents/adr/0029).
 *
 * The CLI takes the paths as arguments when any are given, and otherwise as
 * newline-separated stdin, so the shell verify and the workflow both pipe a
 * `git diff --name-only` listing into it. It prints nothing and exits 0 when
 * the change is docs-only, 1 otherwise; the exit code is the whole verdict.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Whether every changed path is a markdown file. An empty list, a missing
 * list and a list holding any non-markdown path are all not docs-only.
 */
export const isDocsOnlyChange = (paths) => {
  if (!Array.isArray(paths)) {
    return false;
  }

  const changed = paths
    .map((path) => String(path).trim())
    .filter((path) => path.length > 0);

  return changed.length > 0 && changed.every((path) => path.endsWith(".md"));
};

const main = () => {
  const argv = process.argv.slice(2);
  const paths = argv.length > 0 ? argv : readFileSync(0, "utf8").split(/\r?\n/);

  process.exitCode = isDocsOnlyChange(paths) ? 0 : 1;
};

// `import.meta.main` reads better and is Node 22.18's, which nothing here
// declares. Below it the property is undefined, so the guard would skip every
// line and exit 0 having printed nothing — the silence this file exists to end.
const invoked =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invoked) {
  main();
}
