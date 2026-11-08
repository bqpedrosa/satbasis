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
