#!/usr/bin/env node
//
// The weekly security.yml scans, locally and pinned to the same versions
// (semgrep 1.177.0, gitleaks 8.30.1).  pnpm security
//
// The four checks are `pnpm audit --audit-level=high`, semgrep over
// `.semgrep/rules` and the public packs, `gitleaks git .` over the whole
// history, and `node scripts/semgrep-rule-fixtures.mjs`, which proves every
// rule in `.semgrep/rules` still fires; the weekly job runs the same pass in
// its own job (§9.4, docs/agents/adr/0027, docs/agents/adr/0028).
//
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
