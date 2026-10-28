#!/usr/bin/env node
/**
 * The changed-files mutation evidence this tree needs, and whether it is
 * current.
 *
 * The Stryker run itself is not here: `docs/agents/test-strategy.md` gives it
 * to the implement stage, once per iteration, and CI runs it per package. What
 * was missing was a caller for its report — the gate that reads it existed and
 * nobody ran it, so a diff whose changed code no test executes reached review
 * as a green tree (run 181). This fails closed instead:
 *
 *   - a changed source with no report at all is a failure, where the gate
 *     script alone says "nothing to check";
 *   - a report whose recorded source is not the source on disk is a failure,
 *     so the five-minute run cannot be inherited from an earlier tree;
 *   - the coverage rule itself stays in the library both callers read.
 *
 * Exit zero when every changed source is covered by current evidence.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  missingFromReport,
  selectChanged,
  staleEvidence,
  uncoveredMutants,
} from "./lib/mutation-evidence.mjs";

const PACKAGES = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("./lib/mutation-packages.json", import.meta.url)),
    "utf8",
  ),
);

const REPORT = "reports/mutation/pull-request.json";

const git = (args) =>
  execFileSync("git", args, { encoding: "utf8", stdio: "pipe" }).trim();

const mergeBase = () => {
  for (const candidate of ["origin/master", "master"]) {
    try {
      return git(["merge-base", candidate, "HEAD"]);
    } catch {}
  }
  throw new Error(
    "cannot find a merge base with master; pass one as the argument",
  );
};

const changedPaths = (base) => {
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

const failures = [];
const base = process.argv[2] ?? mergeBase();
const selected = selectChanged(PACKAGES, changedPaths(base));

if (selected.length === 0) {
  console.log("Mutation evidence: no changed sources to cover.");
  process.exit(0);
}

for (const entry of selected) {
  const reportPath = join(entry.dir, REPORT);
  const shownReport = `${entry.dir}/${REPORT}`;
  const mutate = entry.files.join(",");

  if (!existsSync(reportPath)) {
    failures.push(
      `no mutation report at ${shownReport}, and this change touches ` +
        `${entry.files.length} source file(s) ${entry.package} mutates. Run ` +
        `pnpm --filter ${entry.package} exec stryker run ` +
        `stryker.pull-request.config.json --mutate "${mutate}"`,
    );
    continue;
  }

  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  const recorded = Object.keys(report.files ?? {});
  const readSource = (file) => {
    try {
      return readFileSync(join(entry.dir, file), "utf8");
    } catch {
      // A report that names a file this tree no longer has is stale evidence.
      return null;
    }
  };

  for (const file of missingFromReport(report, entry.files)) {
    failures.push(
      `${entry.dir}/${file} changed and no test was run against a mutant of ` +
        `it: ${shownReport} does not cover it. Re-run the changed-files ` +
        `mutation with --mutate "${mutate}"`,
    );
  }

  for (const file of staleEvidence(report, recorded, readSource)) {
    failures.push(
      `${entry.dir}/${file} is not the source ${shownReport} was written ` +
        "from, so its mutants say nothing about this tree. Re-run the " +
        `changed-files mutation with --mutate "${mutate}"`,
    );
  }

  for (const { file, line } of uncoveredMutants(report)) {
    failures.push(
      `${entry.dir}/${file}:${line} is changed code no test executes`,
    );
  }
}

if (failures.length === 0) {
  const files = selected.flatMap((entry) =>
    entry.files.map((file) => `${entry.dir}/${file}`),
  );
  console.log(
    `Mutation evidence: current for ${files.length} changed source file(s) ` +
      `(${files.join(", ")}).`,
  );
  process.exit(0);
}

for (const failure of failures) {
  console.error(`::error::${failure}`);
}
console.error(
  `Mutation evidence failed: ${failures.length} change(s) this tree cannot ` +
    "show a mutation report for.",
);
process.exit(1);
