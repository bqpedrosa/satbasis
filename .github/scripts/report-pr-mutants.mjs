import { existsSync, readFileSync } from "node:fs";

const reportPath =
  process.argv[2] ?? "packages/core/reports/mutation/pull-request.json";
const limit = Number(process.argv[3] ?? 40);

if (!existsSync(reportPath)) {
  console.log(`No mutation report at ${reportPath}.`);
  process.exit(0);
}

const report = JSON.parse(readFileSync(reportPath, "utf8"));

let killed = 0;
let survived = 0;
let uncovered = 0;
const survivors = [];

for (const [file, data] of Object.entries(report.files ?? {})) {
  for (const mutant of data.mutants ?? []) {
    if (mutant.status === "Killed" || mutant.status === "Timeout") {
      killed += 1;
    } else if (mutant.status === "Survived") {
      survived += 1;
      survivors.push({ file, mutant });
    } else if (mutant.status === "NoCoverage") {
      uncovered += 1;
      survivors.push({ file, mutant });
    }
  }
}

const total = killed + survived + uncovered;

if (total === 0) {
  console.log("The mutation report contains no mutants.");
  process.exit(0);
}

const score = ((killed / total) * 100).toFixed(2);
console.log(
  killed +
    " of " +
    total +
    " mutants killed (" +
    score +
    "%), " +
    survived +
    " survived, " +
    uncovered +
    " never executed.",
);
console.log("");

if (survivors.length === 0) {
  console.log("Every mutant in the changed files is killed.");
  process.exit(0);
}

console.log("| file | line | mutation | became | status |");
console.log("| --- | --- | --- | --- | --- |");

for (const { file, mutant } of survivors.slice(0, limit)) {
  const line = mutant.location?.start?.line ?? "?";
  const replacement = String(mutant.replacement ?? "").replace(/\|/g, "\\|");
  console.log(
    "| " +
      file +
      " | " +
      line +
      " | " +
      mutant.mutatorName +
      " | `" +
      replacement +
      "` | " +
      mutant.status +
      " |",
  );
}

if (survivors.length > limit) {
  console.log("");
  console.log(
    survivors.length -
      limit +
      " further survivors are in the report. A surviving mutant is behaviour no test asserts: add the assertion, or record why it cannot be killed.",
  );
}
