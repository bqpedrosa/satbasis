#!/usr/bin/env node
/**
 * The changed-lines coverage gate `scripts/factory-verify.sh` runs last: the
 * changed source files under the package directories `coverage-packages.json`
 * names, judged against the unit suites' istanbul report, printed as
 *
 *     PASS coverage-changed
 *     FAIL coverage-changed:<repository-relative source>:<line>
 *     FAIL coverage-changed
 *
 * The first is printed only when every judged changed line is executed; the
 * second is one line per changed line no test executes, with the line as its
 * stable key — the defect is that line, and nothing about it changes between
 * attempts; the third is the gate saying it could not produce a verdict at all
 * (no merge base, no runnable suite, no readable artifact). A run that judged
 * nothing prints no line, because a gate that did not run must not read as one
 * that passed (ADR-0011).
 *
 * The judged paths are changed source under `packages/core/src`,
 * `apps/api/src` and `apps/web/src`. `pnpm verify`, CI's `checks` job and
 * `.githooks/pre-push` do not run it, so no pull request, hook or draft gate
 * fails a change on a line no unit test executes (ADR-0020 is the decision,
 * its measured cost and the paths it cannot see).
 *
 * `pnpm test:unit` runs before this gate, so the artifact is on disk and the
 * `turbo run test:unit` below is a cache replay, not a second suite. Asking turbo
 * for the artifact is also what ties it to this tree (ADR-0020): a cache hit
 * restores the bytes from the content key, and a miss runs the suite once, so an
 * artifact absent or left over from other bytes cannot pass as evidence.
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
