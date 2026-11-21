import { execFileSync } from "node:child_process";

const [baseSha, packageDir, includePattern, excludePattern] =
  process.argv.slice(2);

if (!baseSha || !packageDir || !includePattern) {
  console.error(
    "usage: select-changed-mutation-files.mjs <baseSha> <packageDir> <includeRegex> [excludeRegex]",
  );
  process.exit(2);
}

const include = new RegExp(includePattern);
const exclude = excludePattern ? new RegExp(excludePattern) : null;

const changed = execFileSync("git", ["diff", "--name-only", baseSha, "HEAD"], {
  encoding: "utf8",
})
  .split("\n")
  .map((line) => line.replace(/\\/g, "/").trim())
  .filter(Boolean);

const selected = changed.filter((path) => {
  if (!path.startsWith(`${packageDir}/`)) {
    return false;
  }
  if (!/\.tsx?$/.test(path) || /\.d\.ts$/.test(path)) {
    return false;
  }
  if (/\.(test|spec)\.tsx?$/.test(path) || /(^|\/)index\.tsx?$/.test(path)) {
    return false;
  }
  if (!include.test(path)) {
    return false;
  }
  if (exclude?.test(path)) {
    return false;
  }
  return true;
});

process.stdout.write(
  selected.map((path) => path.slice(packageDir.length + 1)).join(","),
);
