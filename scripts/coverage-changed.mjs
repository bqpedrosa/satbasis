#!/usr/bin/env node
/**
 * The changed-lines coverage gate `scripts/factory-verify.sh` runs last: judges
 * changed source under `coverage-packages.json` against the unit suites'
 * istanbul report, printing PASS, one FAIL line per unexecuted changed line, or
 * FAIL when it cannot reach a verdict; silence means nothing was judged.
 * A file missing from the artifact is silent because only a package's own unit
 * suite instruments its paths (ADR-0020). Pinned by
 * scripts/coverage-changed.test.mjs; ADR-0020, ADR-0015.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  changedLines,
  changedPaths,
  resolveBase,
} from "./lib/changed-paths.mjs";
import {
  artifactPaths,
  FAIL_LINE,
  judge,
  judgedPaths,
} from "./lib/coverage-changed.mjs";

const PACKAGES = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("./lib/coverage-packages.json", import.meta.url)),
    "utf8",
  ),
);

const ARTIFACT_FILE = "coverage/coverage-final.json";

/** The turbo entry `pnpm exec turbo` resolves to from the judged tree. */
const turboBinary = (cwd) => {
  const manifest = createRequire(resolve(cwd, "package.json")).resolve(
    "turbo/package.json",
  );
  const { bin } = JSON.parse(readFileSync(manifest, "utf8"));
  return join(dirname(manifest), typeof bin === "string" ? bin : bin.turbo);
};

/** One run of the judged packages' unit suites, whose artifact is what it leaves. */
const runUnitSuites = (judged) => {
  const result = spawnSync(
    process.execPath,
    [
      turboBinary(process.cwd()),
      "run",
      "test:unit",
      ...judged.map((entry) => `--filter=${entry.package}`),
    ],
    { encoding: "utf8", stdio: "pipe" },
  );

  return {
    ok: result.status === 0,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
};

const bail = (reason) => {
  console.log(`  ${reason}`);
  console.log(FAIL_LINE);
  return 1;
};

const readArtifact = (dir) => {
  try {
    const artifact = JSON.parse(readFileSync(join(dir, ARTIFACT_FILE), "utf8"));
    const paths = artifactPaths(artifact, process.cwd());
    return Object.keys(paths).length > 0 ? paths : null;
  } catch {
    return null;
  }
};

const main = () => {
  let base;
  try {
    base = resolveBase(process.argv[2]);
  } catch (error) {
    return bail(error.message);
  }

  let paths;
  try {
    paths = changedPaths(base);
  } catch (error) {
    return bail(`could not read the changed paths: ${error.message}`);
  }

  const judged = judgedPaths(PACKAGES, paths);
  if (judged.length === 0) return 0;

  let changed;
  try {
    changed = changedLines(
      base,
      judged.flatMap((entry) => entry.files),
    );
  } catch (error) {
    return bail(`could not read the changed lines: ${error.message}`);
  }

  let run;
  try {
    run = runUnitSuites(judged);
  } catch (error) {
    return bail(error.message);
  }
  if (!run.ok) {
    console.log(run.output);
    return bail("the unit suites did not finish");
  }

  const artifacts = Object.fromEntries(
    judged.map((entry) => [entry.dir, readArtifact(entry.dir)]),
  );
  const verdict = judge({ judged, changed, artifacts });

  for (const line of verdict.diagnostics) console.log(line);
  for (const line of verdict.lines) console.log(line);

  return verdict.passed ? 0 : 1;
};

process.exitCode = main();
