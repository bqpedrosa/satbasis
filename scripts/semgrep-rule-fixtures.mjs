#!/usr/bin/env node
//
// Proves every rule `.semgrep/rules` holds still fires: each rule carries a
// seeded violating and a clean snippet under `.semgrep/fixtures/<rule id>/`,
// which this copies into a temporary tree at the path its first line declares
// and scans once. A rule that fires on nothing, a rule with no fixture, a
// fixture whose rule is gone and a scan that could not run each fail the pass
// naming what is wrong rather than reading as a green.
//
// What it cannot see: a seeded snippet proves the rule fires on that snippet
// rather than on the code the rule was written for, and a clean half is no more
// than the engine reading it, so a snippet the engine parses permissively —
// `export const = ;` is listed in `paths.scanned` and yields no result rather
// than an `errors[]` entry — passes without proving the pattern's negative.
//
// It is a step of `pnpm security` and of the weekly job in
// `.github/workflows/security.yml` (CONTRIBUTING.md §9.4, ADR-0027,
// ADR-0028). Only the weekly job runs it under the pinned engine: its
// `rules` job installs semgrep 1.177.0 (`SEMGREP_VERSION`) and fails
// unless `semgrep --version` matches. The local run uses whatever
// `semgrep` `augmentPath()` finds on `PATH`, asserting no version and
// naming `SEMGREP_INSTALL_HINT` only as the hint printed when none
// is found. It is still outside `pnpm verify`, `pnpm lint` and
// `pnpm test:scripts`: semgrep is not a binary the harness guarantees,
// so a gate that needs it is a gate people learn to skip.
// `pnpm security:rules` runs it alone.
//
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { augmentPath, SEMGREP_INSTALL_HINT } from "./lib/security-tools.mjs";

const RULES_DIR = join(".semgrep", "rules");
const FIXTURES_DIR = join(".semgrep", "fixtures");
const RULE_ID = /^\s*-\s*id:\s*["']?([^"'\s]+)["']?\s*$/;
const FIXTURE_PATH = /^\/\/\s*semgrep-fixture:\s*(\S+)\s*$/;
const HALVES = ["violating", "clean"];
const EXPECTED_FINDINGS = { violating: 1, clean: 0 };

const isRuleId = (checkId, id) => checkId === id || checkId.endsWith(`.${id}`);

const readRuleIds = (problems) => {
  let entries;

  try {
    entries = readdirSync(RULES_DIR, { withFileTypes: true });
  } catch (error) {
    problems.push(`cannot read ${RULES_DIR}: ${error.message}`);
    return [];
  }

  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();

  if (files.length === 0) {
    problems.push(`${RULES_DIR} holds no rule file`);
    return [];
  }

  const owner = new Map();

  for (const file of files) {
    const path = join(RULES_DIR, file);
    let source;

    try {
      source = readFileSync(path, "utf8");
    } catch (error) {
      problems.push(`cannot read ${path}: ${error.message}`);
      continue;
    }

    const ids = source
      .split(/\r?\n/)
      .map((line) => RULE_ID.exec(line))
      .filter((match) => match !== null)
      .map((match) => match[1]);

    if (ids.length === 0) {
      problems.push(`${path} declares no rule id`);
      continue;
    }

    for (const id of ids) {
      if (owner.has(id)) {
        problems.push(
          `rule id ${id} is declared by ${owner.get(id)} and ${file}`,
        );
      } else {
        owner.set(id, file);
      }
    }
  }

  return [...owner.keys()].sort();
};

const compareFixtureSet = (ids, problems) => {
  let directories;

  try {
    directories = readdirSync(FIXTURES_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    problems.push(
      `cannot read ${FIXTURES_DIR}: ${error.message}; every rule needs a violating and a clean fixture`,
    );
    return;
  }

  const present = new Set(directories);

  for (const id of ids) {
    if (!present.has(id)) {
      problems.push(
        `rule ${id} has no fixture directory (${join(FIXTURES_DIR, id)})`,
      );
      continue;
    }

    for (const half of HALVES) {
      const file = join(FIXTURES_DIR, id, `${half}.txt`);

      if (!existsSync(file)) {
        problems.push(`rule ${id} is missing its ${half} fixture (${file})`);
      }
    }
  }

  const known = new Set(ids);

  for (const directory of directories) {
    if (!known.has(directory)) {
      problems.push(
        `fixture directory ${join(FIXTURES_DIR, directory)} names no rule id in ${RULES_DIR}`,
      );
    }
  }
};

const readFixture = (file) => {
  let text;

  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    throw new Error(`cannot read ${file}: ${error.message}`);
  }

  const lines = text.split(/\r?\n/);
  const match = FIXTURE_PATH.exec(lines[0] ?? "");

  if (match === null) {
    throw new Error(
      `${file}: first line must read "// semgrep-fixture: <repo-relative path>"`,
    );
  }

  const declared = match[1];

  if (isAbsolute(declared) || declared.split(/[\\/]/).includes("..")) {
    throw new Error(
      `${file}: ${declared} is not a path inside the temporary tree`,
    );
  }

  const snippet = lines.slice(1).join("\n");

  if (snippet.trim() === "") {
    throw new Error(`${file}: declares ${declared} but carries no snippet`);
  }

  return { declared, snippet };
};

const engineMessage = (payload) =>
  payload.errors
    .map((error) => error.long_msg ?? error.message ?? JSON.stringify(error))
    .join("; ");

const runScan = (root) => {
  const result = spawnSync(
    "semgrep",
    ["scan", "--json", "--metrics=off", "--config", RULES_DIR, root],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );

  if (result.error) {
    return { error: result.error.message };
  }

  let payload;

  try {
    payload = JSON.parse(result.stdout);
  } catch {
    const engine = [result.stderr, result.stdout]
      .map((text) => (text ?? "").trim())
      .filter((text) => text !== "")
      .join(" ")
      .slice(0, 2000);

    return {
      error: `semgrep printed no JSON (status ${result.status}): ${engine || "no output"}`,
    };
  }

  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    return { error: `semgrep reported: ${engineMessage(payload)}` };
  }

  if (result.status !== 0) {
    return { error: `semgrep exited with status ${result.status}` };
  }

  if (!Array.isArray(payload.results)) {
    return { error: "semgrep printed JSON with no result list" };
  }

  const scanned = Array.isArray(payload.paths?.scanned)
    ? payload.paths.scanned
    : [];

  return { results: payload.results, scanned };
};

const checkFixture = (id, half, directory) => {
  const expected = EXPECTED_FINDINGS[half];
  const file = join(directory, `${half}.txt`);
  const label = `${id} ${half}`;
  let fixture;

  try {
    fixture = readFixture(file);
  } catch (error) {
    return { half, ok: false, message: `FAIL ${label} → ${error.message}` };
  }

  const root = mkdtempSync(join(tmpdir(), "satbasis-semgrep-"));

  try {
    const target = join(root, fixture.declared);

    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, fixture.snippet, "utf8");

    const scan = runScan(root);

    if (scan.error !== undefined) {
      return {
        half,
        ok: false,
        message: `FAIL ${label} ${fixture.declared} → ${scan.error}`,
      };
    }

    if (!scan.scanned.includes(target)) {
      return {
        half,
        ok: false,
        message: `FAIL ${label} ${fixture.declared} → semgrep did not scan the declared path`,
      };
    }

    const findings = scan.results.filter(
      (result) => isRuleId(result.check_id, id) && result.path === target,
    );

    if (findings.length !== expected) {
      return {
        half,
        ok: false,
        message: `FAIL ${label} ${fixture.declared} → ${findings.length} finding(s), expected ${expected}`,
      };
    }

    const counted = findings.length === 1 ? "finding" : "findings";

    return {
      half,
      ok: true,
      message: `PASS ${label} ${fixture.declared} → ${findings.length} ${counted}`,
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

augmentPath();

const problems = [];
const ids = readRuleIds(problems);

if (ids.length > 0) {
  compareFixtureSet(ids, problems);
}

if (problems.length > 0) {
  for (const problem of problems) {
    process.stderr.write(`FAIL ${problem}\n`);
  }
  process.stderr.write(
    `\nSemgrep rule fixtures failed: ${problems.length} problem(s)\n`,
  );
  process.exitCode = 1;
} else {
  const engine = spawnSync("semgrep", ["--version"], { encoding: "utf8" });

  if (engine.error || engine.status !== 0) {
    process.stderr.write(
      `semgrep not found on PATH. ${SEMGREP_INSTALL_HINT}\n`,
    );
    process.exitCode = 1;
  } else {
    const results = ids.flatMap((id) =>
      HALVES.map((half) => checkFixture(id, half, join(FIXTURES_DIR, id))),
    );
    const failed = results.filter((result) => !result.ok);
    const violating = results.filter(
      (result) => result.half === "violating",
    ).length;
    const clean = results.filter((result) => result.half === "clean").length;

    for (const result of results) {
      process.stdout.write(`${result.message}\n`);
    }

    process.stdout.write(
      `\n${failed.length === 0 ? "PASS" : "FAIL"} semgrep rule fixtures: ${ids.length} rules, ${violating} violating fixtures, ${clean} clean fixtures, ${failed.length} failed\n`,
    );

    if (failed.length > 0) {
      process.exitCode = 1;
    }
  }
}
