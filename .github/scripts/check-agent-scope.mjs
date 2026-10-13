import { execFileSync } from "node:child_process";

const BLOCKED = [
  /^\.github\//,
  /^scripts\//,
  /^\.agents\//,
  /^AGENTS\.md$/,
  /^CONTRIBUTING\.md$/,
  /^biome\.json$/,
  /^docs\/design\/adr\//,
  /(^|\/)stryker[^/]*\.config\.json$/,
  /(^|\/)vitest[^/]*\.config\.[A-Za-z0-9]+$/,
];

const base = process.argv[2];

const fromDiff = (range) =>
  execFileSync("git", ["diff", "--name-only", range], { encoding: "utf8" })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

// `git status --porcelain` prints `XY path`: two status characters, a space,
// then the path. An unstaged change is " M path", so the leading space is part
// of the three-character prefix. Slice the raw line; trimming first would eat
// that space and drop the first character of the path.
const fromStatus = () =>
  execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" })
    .split("\n")
    .map((line) => line.replace(/\r$/, ""))
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const entry = line.slice(3);
      return entry.includes(" -> ") ? entry.split(" -> ")[1] : entry;
    });

const changed = (base ? fromDiff(`${base}...HEAD`) : fromStatus()).map((path) =>
  path.replace(/\\/g, "/").replace(/^"|"$/g, ""),
);

const violations = changed.filter((path) =>
  BLOCKED.some((pattern) => pattern.test(path)),
);

if (violations.length === 0) {
  console.log(
    `Agent stayed in scope across ${changed.length} changed file(s).`,
  );
  process.exit(0);
}

for (const path of violations) {
  console.error(
    `::error::the agent changed a protected path: ${path}. A change here needs a human.`,
  );
}

console.error(
  `Agent scope failed: ${violations.length} protected file(s) changed. Revert them, or make the change in a pull request a human opens.`,
);
process.exit(1);
