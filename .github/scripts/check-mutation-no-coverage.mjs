import { existsSync, readFileSync } from "node:fs";

const reportPath = process.argv[2] ?? "reports/mutation/pull-request.json";

if (!existsSync(reportPath)) {
  console.log(`No mutation report at ${reportPath}; nothing to check.`);
  process.exit(0);
}

const report = JSON.parse(readFileSync(reportPath, "utf8"));
const uncovered = [];

for (const [file, data] of Object.entries(report.files ?? {})) {
  for (const mutant of data.mutants ?? []) {
    if (mutant.status === "NoCoverage") {
      uncovered.push({
        file,
        line: mutant.location?.start?.line ?? "?",
      });
    }
  }
}

if (uncovered.length === 0) {
  console.log("Every mutant in the changed files is executed by a test.");
  process.exit(0);
}

for (const { file, line } of uncovered) {
  console.error(`::error::${file}:${line} is changed code no test executes`);
}

console.error(
  `Mutation coverage failed: ${uncovered.length} changed mutant(s) with no test. Add a test at the seam, or split the change so the untested line is not introduced here.`,
);
process.exit(1);
