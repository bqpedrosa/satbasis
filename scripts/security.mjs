#!/usr/bin/env node
//
// The weekly security.yml scans, locally and pinned to the same versions
// (semgrep 1.177.0, gitleaks 8.30.1), because the workflow is off for the
// freeze.  pnpm security
//
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

// A user-scoped install can sit outside PATH: pip's per-user Scripts dir, or
// the WinGet package dir. Prepend any that exist.
function augmentPath() {
  const home = homedir();
  const candidates = [
    join(home, "AppData", "Roaming", "Python", "Python312", "Scripts"),
    join(home, ".local", "bin"),
    "/usr/local/bin",
    join(home, "AppData", "Local", "Microsoft", "WinGet", "Links"),
  ];
  const packages = join(
    home,
    "AppData",
    "Local",
    "Microsoft",
    "WinGet",
    "Packages",
  );
  if (existsSync(packages)) {
    for (const entry of readdirSync(packages)) {
      candidates.push(join(packages, entry));
    }
  }
  const additions = candidates.filter((dir) => existsSync(dir));
  process.env.PATH = [...additions, process.env.PATH].join(delimiter);
}

function run(label, command, installHint) {
  process.stdout.write(`\n=== ${label} ===\n`);
  // One command string, not an args array: spawnSync warns with both a shell
  // and args (DEP0190), and the shell is needed for pnpm's Windows shim.
  const result = spawnSync(command, { stdio: "inherit", shell: true });
  if (result.status === 127 || result.status === 9009) {
    console.error(`\n${command.split(" ")[0]} not found. ${installHint}`);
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
  "Install: pip install --user semgrep==1.177.0",
);
run(
  "secret scan",
  "gitleaks git . --redact --verbose --exit-code 1",
  "Install: winget install Gitleaks.Gitleaks --version 8.30.1",
);

process.stdout.write("\nSecurity checks passed.\n");
