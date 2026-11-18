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
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { changedPaths, resolveBase } from "./lib/changed-paths.mjs";
import {
  missingFromReport,
  REPORT_FILE,
  recordedFiles,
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

const failures = [];

const sourceReader = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    // A source this tree cannot read is asked for evidence rather than exempted.
    return null;
  }
};

const base = resolveBase(process.argv[2]);
const selected = selectChanged(PACKAGES, changedPaths(base), sourceReader);

if (selected.length === 0) {
  console.log("Mutation evidence: no changed sources to cover.");
  process.exit(0);
}

for (const entry of selected) {
  const reportPath = join(entry.dir, REPORT_FILE);
  const shownReport = `${entry.dir}/${REPORT_FILE}`;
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
  const readSource = (file) => sourceReader(join(entry.dir, file));

  for (const file of missingFromReport(report, entry.files)) {
    failures.push(
      `${entry.dir}/${file} changed and no test was run against a mutant of ` +
        `it: ${shownReport} does not cover it. Re-run the changed-files ` +
        `mutation with --mutate "${mutate}"`,
    );
  }

  for (const file of staleEvidence(
    report,
    recordedFiles(report, entry),
    readSource,
  )) {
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
