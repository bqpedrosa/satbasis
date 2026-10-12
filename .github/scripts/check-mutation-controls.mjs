import { readFileSync } from "node:fs";

const reportPath =
  process.argv[2] ?? "packages/core/reports/mutation/mutation.json";

const CONTROLS = [
  {
    reportKey: "src/ledger/merge.ts",
    sourcePath: "packages/core/src/ledger/merge.ts",
    marker: "const mergeBaseFields = (",
    mutatorName: "BlockStatement",
    expected: "Killed",
  },
];

const failures = [];
let report;

try {
  report = JSON.parse(readFileSync(reportPath, "utf8"));
} catch (error) {
  console.error(
    "::error::cannot read the mutation report at " +
      reportPath +
      ": " +
      error.message +
      ". Run the mutation suite before the controls.",
  );
  process.exit(1);
}

let checked = 0;

const reportsCore = /packages[\\/]core/.test(reportPath);

let killed = 0;
let total = 0;

for (const data of Object.values(report.files ?? {})) {
  for (const mutant of data.mutants ?? []) {
    total += 1;
    if (mutant.status === "Killed") {
      killed += 1;
    }
  }
}

if (total > 0 && killed === 0) {
  failures.push(
    "the report contains " +
      total +
      " mutant(s) and not one killed, so the runner is not executing the suite. Check the vitest version against @stryker-mutator/vitest-runner before trusting the mutation score.",
  );
}

for (const control of reportsCore ? CONTROLS : []) {
  const lines = readFileSync(control.sourcePath, "utf8").split(/\r?\n/);
  const line = lines.findIndex((text) => text.includes(control.marker)) + 1;

  if (line === 0) {
    failures.push(
      "cannot locate " +
        control.marker +
        " in " +
        control.sourcePath +
        " any more, so the control in check-mutation-controls.mjs needs updating",
    );
    continue;
  }

  const mutants = report.files?.[control.reportKey]?.mutants ?? [];
  const matched = mutants.filter(
    (mutant) =>
      mutant.mutatorName === control.mutatorName &&
      mutant.location?.start?.line === line,
  );

  if (matched.length === 0) {
    failures.push(
      "no " +
        control.mutatorName +
        " mutant reported for " +
        control.reportKey +
        " line " +
        line +
        ", so the report is missing mutants it should contain",
    );
    continue;
  }

  for (const mutant of matched) {
    checked += 1;
    if (mutant.status !== control.expected) {
      failures.push(
        control.reportKey +
          ":" +
          line +
          " " +
          control.mutatorName +
          " reported " +
          mutant.status +
          ", expected " +
          control.expected +
          ". The suite kills this mutant when it is applied, so the runner is not executing it. Check the vitest version against @stryker-mutator/vitest-runner before trusting the mutation score.",
      );
    }
  }
}

for (const failure of failures) {
  console.error(`::error::${failure}`);
}

if (failures.length > 0) {
  console.error(
    `Mutation controls failed: ${failures.length} unmet expectation(s).`,
  );
  process.exit(1);
}

console.log(
  reportsCore
    ? "Mutation controls passed: " +
        checked +
        " control mutant(s) behaved as expected."
    : "Mutation controls passed: the report killed " +
        killed +
        " of " +
        total +
        " mutant(s).",
);
