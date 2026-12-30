#!/usr/bin/env node
// The weekly security.yml scans run locally at the same pins
// (semgrep 1.177.0, gitleaks 8.30.1): audit, semgrep, gitleaks and the rule
// fixtures. `pnpm security` runs all four; the fixture pass is also the weekly
// job's own step, outside `pnpm verify`, `pnpm lint` and `pnpm test:scripts`
// because semgrep is not guaranteed (ADR-0011, ADR-0027, ADR-0028).
// Its oracle is the weekly workflow; the fixture pass above is its check.
import { spawnSync } from "node:child_process";
import { augmentPath, SEMGREP_INSTALL_HINT } from "./lib/security-tools.mjs";

function run(label, command, installHint) {
  process.stdout.write(`\n=== ${label} ===\n`);
  // One command string, not an args array: spawnSync warns with both a shell
  // and args (DEP0190), and the shell is needed for pnpm's Windows shim.
  const result = spawnSync(command, { stdio: "inherit", shell: true });
  if (result.status === 127 || result.status === 9009) {
    const hint = installHint === undefined ? "" : ` ${installHint}`;
    console.error(`\n${command.split(" ")[0]} not found.${hint}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

augmentPath();

run("dependency audit", "pnpm audit --audit-level=high");
run(
  "semgrep",
  "semgrep scan --error --metrics=off --config p/typescript --config p/react --config p/secrets --config ./.semgrep/rules",
  SEMGREP_INSTALL_HINT,
);
run(
  "secret scan",
  "gitleaks git . --redact --verbose --exit-code 1",
  "Install: winget install Gitleaks.Gitleaks --version 8.30.1",
);
run("semgrep rule fixtures", "node scripts/semgrep-rule-fixtures.mjs");

process.stdout.write("\nSecurity checks passed.\n");
