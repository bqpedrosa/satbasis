import { execFileSync } from "node:child_process";
import { selectChanged } from "../../scripts/lib/mutation-evidence.mjs";

const [baseSha, packageDir, includePattern, excludePattern] =
  process.argv.slice(2);

if (!baseSha || !packageDir || !includePattern) {
  console.error(
    "usage: select-changed-mutation-files.mjs <baseSha> <packageDir> <includeRegex> [excludeRegex]",
  );
  process.exit(2);
}

// A removed path is not a source this tree can mutate or a report can cover.
const changed = execFileSync(
  "git",
  ["diff", "--name-only", "--diff-filter=ACMR", baseSha, "HEAD"],
  { encoding: "utf8" },
)
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean);

// The selection rules live in the library every other caller reads, so this
// copy cannot drift from the one the local check applies.
const [entry] = selectChanged(
  [
    {
      dir: packageDir,
      include: includePattern,
      exclude: excludePattern === "" ? undefined : excludePattern,
    },
  ],
  changed,
);

process.stdout.write((entry?.files ?? []).join(","));
