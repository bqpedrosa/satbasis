import { readFileSync } from "node:fs";

const reportPath =
  process.argv[2] ?? "packages/core/reports/mutation/mutation.json";

/**
 * A runner that fails to activate a mutant reports it Survived however well the
 * suite asserts it. Static mutants are activated while the module loads and keep
 * dying; runtime mutants are activated per test and are the first casualty of a
 * @stryker-mutator/vitest-runner that no longer understands vitest. A report
 * that executes runtime mutants and kills none of them is therefore a runner
 * fault, not a weak suite, and must fail here whatever score it carries.
 */
const runnerHint =
  "The suite kills mutants of this kind when the mutation is applied, so the runner is not executing them. Check the vitest version against @stryker-mutator/vitest-runner before trusting the mutation score.";

/**
 * Hand-verified mutants, per package. Keep these to the ones whose killing test
 * is known by name: the generic runtime check above catches a runner that stops
 * activating anything, these catch a runner that activates the wrong thing.
 */
const packageControls = {
  core: [
    {
      reportKey: "src/ledger/merge.ts",
      sourcePath: "packages/core/src/ledger/merge.ts",
      marker: "const mergeBaseFields = (",
      mutatorName: "BlockStatement",
      expected: "Killed",
    },
  ],
};

function packageOf(path) {
  if (/packages[\\/]core/.test(path)) {
    return "core";
  }
  if (/apps[\\/]api/.test(path)) {
    return "api";
  }
  if (/apps[\\/]web/.test(path)) {
    return "web";
  }
  return undefined;
}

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

let killed = 0;
let total = 0;
let runtimeKilled = 0;
let runtimeExecuted = 0;

for (const data of Object.values(report.files ?? {})) {
  for (const mutant of data.mutants ?? []) {
    total += 1;
    if (mutant.status === "Killed") {
      killed += 1;
    }
    if (mutant.static === true) {
      continue;
    }
    // A runtime mutant no test reaches is the no-coverage gate's finding, not
    // this one's, so only the executed ones count towards the runner check.
    if ((mutant.coveredBy?.length ?? 0) > 0) {
      runtimeExecuted += 1;
      if (mutant.status === "Killed") {
        runtimeKilled += 1;
      }
    }
  }
}

if (total > 0 && killed === 0) {
  failures.push(
    "the report contains " +
      total +
      " mutant(s) and not one killed, so the runner is not executing the suite. " +
      runnerHint,
  );
}

if (runtimeExecuted > 0 && runtimeKilled === 0) {
  failures.push(
    "the report executes " +
      runtimeExecuted +
      " runtime mutant(s) and kills none of them, while " +
      killed +
      " of " +
      total +
      " mutant(s) died. " +
      runnerHint,
  );
}

let checked = 0;

for (const control of packageControls[packageOf(reportPath)] ?? []) {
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
          ". " +
          runnerHint,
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

const controlSummary =
  checked > 0 ? `, and ${checked} control mutant(s) behaved as expected.` : ".";

console.log(
  "Mutation controls passed: killed " +
    killed +
    " of " +
    total +
    " mutant(s), " +
    runtimeKilled +
    " of them runtime" +
    controlSummary,
);
