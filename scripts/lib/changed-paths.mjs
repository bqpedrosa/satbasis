/**
 * The paths a tree has changed, and the base they are read against.
 *
 * `verify` judges the files on disk, so its selection is the tracked diff
 * against the merge base plus the untracked files (CONTRIBUTING §3.2). CI's
 * selection reads a committed diff instead, because a fresh checkout has no
 * working tree worth reading. Both callers of this module are local, so there
 * is one copy of the local rule rather than one per caller.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const git = (args) =>
  execFileSync("git", args, { encoding: "utf8", stdio: "pipe" }).trim();

export const mergeBase = () => {
  for (const candidate of ["origin/master", "master"]) {
    try {
      return git(["merge-base", candidate, "HEAD"]);
    } catch {}
  }
  throw new Error(
    "cannot find a merge base with master; pass one as the argument",
  );
};

/** The base an explicit argument names, or the one this tree shares with master. */
export const resolveBase = (argument) => argument ?? mergeBase();

export const changedPaths = (base) => {
  // A removed path is not a source this tree can mutate or a report can cover.
  const tracked = git([
    "diff",
    "--name-only",
    "--diff-filter=ACMR",
    base,
  ]).split("\n");
  const untracked = git(["ls-files", "--others", "--exclude-standard"]).split(
    "\n",
  );
  return [...tracked, ...untracked].map((line) => line.trim()).filter(Boolean);
};

const untracked = (path) =>
  git(["ls-files", "--others", "--exclude-standard", "--", path]) !== "";

/** Every line a file has, 1-based, which is what an untracked file adds. */
const wholeFile = (path) => {
  const lines = readFileSync(path, "utf8").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines.map((_, index) => index + 1);
};

/**
 * The lines a tree changed, per path, on the new side of the diff.
 *
 * A hunk header names the new-side range (`@@ -a,b +c,d @@` is lines `c … c+d-1`)
 * and a hunk that only removes lines (`d = 0`) contributes none, because a removed
 * line is not a line this tree has. A path the diff does not name is an untracked
 * file, and every line of it is new. A tracked path whose change removes lines and
 * adds none is absent rather than wholly changed.
 */
export const changedLines = (base, paths) => {
  const changed = {};

  for (const path of paths) {
    const diff = git([
      "diff",
      "--unified=0",
      "--no-color",
      "--diff-filter=ACMR",
      base,
      "--",
      path,
    ]);
    const lines = new Set();

    for (const hunk of diff.matchAll(
      /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm,
    )) {
      const start = Number(hunk[1]);
      const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
      for (let line = start; line < start + count; line += 1) {
        lines.add(line);
      }
    }

    if (lines.size === 0) {
      if (!untracked(path)) continue;
      for (const line of wholeFile(path)) lines.add(line);
    }

    if (lines.size > 0) {
      changed[path] = [...lines].sort((left, right) => left - right);
    }
  }

  return changed;
};
