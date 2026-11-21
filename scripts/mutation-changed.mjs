#!/usr/bin/env node
/**
 * The changed-files mutation pass `scripts/factory-verify.sh` runs: for each
 * package the working tree changes a mutable source of, run Stryker over exactly
 * those files and print one line per gate —
 *
 *     PASS mutation-changed
 *     FAIL mutation-changed:<repository-relative source>
 *     FAIL mutation-changed
 *
 * The first is printed only when every selected run finished and no file carries
 * a mutant no test executed; the second is one line per such file; the third is
 * the gate saying it could not produce a trustworthy verdict at all. A run that
 * selected nothing prints no line, because a gate that did not run must not read
 * as one that passed (ADR-0011).
 *
 * Both pull-request configs write instrumentation into the sources
 * (`inPlace: true`), so the pass snapshots the files it hands Stryker and puts
 * them back in a `finally` and on a signal, and a restore that does not come back
 * byte-identical is itself a failure. It bounds its own wall clock so the
 * engine's stage bound is never what kills it mid-instrumentation.
 *
 * The verdict is the report's, never `stryker run`'s exit code: a completed run
 * on this machine has been followed by a failed `taskkill` cleanup that exits
 * non-zero with the report written and the tree restored.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { changedPaths, resolveBase } from "./lib/changed-paths.mjs";
import {
  BUDGET_MS,
  exhausted,
  FAIL_LINE,
  judge,
  judgePass,
  mutableFiles,
  remainingMs,
  reportPath,
  restoreFiles,
  runsFor,
  snapshotFiles,
} from "./lib/mutation-changed.mjs";
import { selectChanged } from "./lib/mutation-evidence.mjs";

const PACKAGES = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("./lib/mutation-packages.json", import.meta.url)),
    "utf8",
  ),
);

const LOG_FILE = "reports/mutation/changed-files.log";

/** The source a selected path holds, or null where this tree has none to read. */
const sourceReader = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
};

/** The Stryker entry CI's `pnpm exec stryker` resolves to, run without a shell. */
const strykerBinary = (dir) => {
  const manifest = createRequire(resolve(dir, "package.json")).resolve(
    "@stryker-mutator/core/package.json",
  );
  const { bin } = JSON.parse(readFileSync(manifest, "utf8"));
  return join(dirname(manifest), typeof bin === "string" ? bin : bin.stryker);
};

const snapshot = { current: null };

const restoreNow = () => {
  if (snapshot.current === null) return [];
  const { files, io } = snapshot.current;
  snapshot.current = null;
  return restoreFiles(files, io);
};

/** The scratch a killed run leaves behind: its backup directory and setup files. */
const tidy = (dir) => {
  rmSync(join(dir, ".stryker-tmp"), { recursive: true, force: true });
  for (const name of readdirSync(dir)) {
    if (/^stryker-setup-\d+\.js$/.test(name)) {
      rmSync(join(dir, name), { force: true });
    }
  }
};

const bail = (reason) => {
  restoreNow();
  console.log(`  ${reason}`);
  console.log(FAIL_LINE);
  process.exit(1);
};

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    restoreNow();
    process.exit(1);
  });
}

process.on("exit", restoreNow);

const base = (() => {
  try {
    return resolveBase(process.argv[2]);
  } catch (error) {
    return bail(error.message);
  }
})();

const selected = (() => {
  try {
    return selectChanged(PACKAGES, changedPaths(base), sourceReader);
  } catch (error) {
    return bail(`could not read the changed paths: ${error.message}`);
  }
})();

const runStryker = (entry, args, timeout) => {
  const log = join(entry.dir, LOG_FILE);
  mkdirSync(dirname(log), { recursive: true });
  const result = spawnSync(
    process.execPath,
    [strykerBinary(entry.dir), ...args],
    { cwd: entry.dir, encoding: "utf8", timeout },
  );
  writeFileSync(log, `${result.stdout ?? ""}${result.stderr ?? ""}`, "utf8");
  return result;
};

const readReport = (entry) => {
  const path = reportPath(entry);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
};

const started = Date.now();
const outcomes = [];

for (const { entry, args } of runsFor(selected)) {
  const elapsed = Date.now() - started;

  if (exhausted(elapsed)) {
    outcomes.push({
      lines: [FAIL_LINE],
      diagnostics: [
        `  the pass reached its ${Math.round(BUDGET_MS / 1000)} s budget before ${entry.dir}`,
      ],
    });
    break;
  }

  const io = { read: readFileSync, write: writeFileSync };
  const files = mutableFiles(entry.dir, (path) =>
    readdirSync(path, { withFileTypes: true }),
  );
  snapshot.current = { files: snapshotFiles(entry.dir, files, io.read), io };

  const diagnostics = [];
  let unrestored = [];
  let result;
  try {
    result = runStryker(entry, args, remainingMs(elapsed));
  } catch (error) {
    diagnostics.push(`  ${entry.dir}: ${error.message}`);
  } finally {
    unrestored = restoreNow();
    tidy(entry.dir);
  }

  if (unrestored.length > 0) {
    outcomes.push({
      lines: [FAIL_LINE],
      diagnostics: [
        `  ${entry.dir}: could not restore ${unrestored.join(", ")}`,
      ],
    });
    break;
  }

  if (result === null || result === undefined) {
    diagnostics.push(`  ${entry.dir}: the run did not start`);
  } else if (result.error) {
    diagnostics.push(`  ${entry.dir}: ${result.error.message}`);
  } else if (result.status !== 0) {
    diagnostics.push(
      `  ${entry.dir}: stryker exited ${result.status}; the verdict is read from the report`,
    );
  }

  const outcome = judge({
    entry,
    files: entry.files,
    report: readReport(entry),
    readSource: (file) => {
      try {
        return readFileSync(join(entry.dir, file), "utf8");
      } catch {
        return null;
      }
    },
  });

  outcomes.push({
    lines: outcome.lines,
    diagnostics: [...diagnostics, ...outcome.diagnostics],
  });
}

const verdict = judgePass(outcomes);

for (const line of verdict.diagnostics) console.log(line);
for (const line of verdict.lines) console.log(line);

process.exitCode = verdict.passed ? 0 : 1;
