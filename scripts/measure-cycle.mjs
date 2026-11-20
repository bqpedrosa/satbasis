#!/usr/bin/env node
/**
 * The baseline issue #455 asks for before anything changes: what the factory's
 * own run records say about the cycle and about what a `verify` attempt costs,
 * printed from `.factory/runs` with the arithmetic in one place so a figure in an
 * ADR can name the command that produced it.
 *
 *     node scripts/measure-cycle.mjs [runs-dir] [--since <yyyy-mm-dd>]
 *
 * `--since` is how a reading is restricted to a window, which is what makes a
 * quoted median repeatable: the ticket's own figure names a window and a date, and
 * one that is not reproducible is not a baseline.
 *
 * Nothing here is a gate and nothing here judges a change: it reads records the
 * engine wrote, on this host, and prints numbers. A runs directory is not in the
 * tree (`.factory/` is ignored), so the default is the one a checkout has and an
 * argument is how another one is measured.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  cycleMs,
  gateOf,
  historyRows,
  mean,
  median,
  minutes,
  quantile,
  stageMs,
  verifyAttempts,
  verifySkips,
  verifyVerdict,
} from "./lib/verify-records.mjs";

const flag = (name) => {
  const index = process.argv.indexOf(name);
  return index === -1 ? null : (process.argv[index + 1] ?? null);
};

const RUNS =
  process.argv
    .slice(2)
    .find((argument, index, all) =>
      argument.startsWith("--") ? false : all[index - 1] !== "--since",
    ) ?? ".factory/runs";

const SINCE = flag("--since");

const readText = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
};

const readJson = (path) => {
  const text = readText(path);
  if (text === null) return null;

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const runIds = () =>
  readdirSync(RUNS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

const window = (records) => {
  const created = records
    .map(({ createdAt }) => createdAt)
    .filter(Number.isFinite);

  if (created.length === 0) return "none";

  const day = (ms) => new Date(ms).toISOString().slice(0, 10);
  return `${day(Math.min(...created))} … ${day(Math.max(...created))}`;
};

const verdictsOf = (dir) => {
  const evidence = join(dir, "evidence");
  if (!existsSync(evidence)) return [];

  return readdirSync(evidence)
    .filter((file) => /^verify-.*\.log$/.test(file))
    .sort()
    .map((file) => verifyVerdict(readText(join(evidence, file)) ?? ""));
};

const recordOf = (id) => {
  const dir = join(RUNS, id);
  const history = historyRows(readText(join(dir, "history.ndjson")) ?? "");
  const status = readJson(join(dir, "status.json"));
  const attempts = verifyAttempts(history);

  return {
    id,
    status,
    history,
    cycle: cycleMs(status),
    spent: stageMs(history),
    verify: attempts.reduce((total, row) => total + row.ms, 0),
    attempts: attempts.length,
    skips: verifySkips(history).length,
    verdicts: verdictsOf(dir),
    changed: readText(join(dir, "diff.patch")) !== null,
    createdAt: Date.parse(status?.createdAt ?? ""),
  };
};

const share = (part, whole) => (whole > 0 ? part / whole : null);

const percent = (value) =>
  value === null ? "n/a" : `${Math.round(value * 1000) / 10}%`;

const lines = [];
const record = (label, value) => lines.push(`${label}\t${value}`);

const main = () => {
  if (!existsSync(RUNS)) {
    console.error(`no run records at ${RUNS}`);
    return 1;
  }

  const since = SINCE === null ? null : Date.parse(SINCE);
  const records = runIds()
    .map(recordOf)
    .filter(({ createdAt }) => since === null || createdAt >= since);
  const attempts = records.flatMap((row) =>
    verifyAttempts(row.history).map((attempt) => attempt.ms),
  );
  const cycles = records.map(({ cycle }) => cycle).filter((ms) => ms !== null);
  const perRunVerifyShares = records
    .filter(({ cycle }) => cycle !== null && cycle > 0)
    .map(({ verify, cycle }) => share(verify, cycle));
  const spentShares = records
    .filter(({ cycle, spent }) => cycle !== null && cycle > 0 && spent > 0)
    .map(({ spent, cycle }) => share(spent, cycle));
  const verifyShares = records
    .filter(({ spent }) => spent > 0)
    .map(({ verify, spent }) => share(verify, spent));

  const passes = new Map();
  const failures = new Map();
  for (const row of records) {
    for (const { passes: passed, failures: failed } of row.verdicts) {
      for (const gate of passed) passes.set(gate, (passes.get(gate) ?? 0) + 1);
      for (const signature of failed) {
        const gate = gateOf(signature);
        failures.set(gate, (failures.get(gate) ?? 0) + 1);
      }
    }
  }

  record("runs", records.length);
  record("window", window(records));
  record("since", SINCE ?? "all of it");
  record(
    "verify attempts",
    `${attempts.length} (${records.flatMap((row) => verifySkips(row.history)).length} skipped)`,
  );
  record(
    "verify attempts per run",
    `median ${median(records.map((row) => row.attempts))}, mean ${Math.round((attempts.length / records.length) * 100) / 100}`,
  );
  record(
    "verify attempt ms",
    `median ${minutes(median(attempts))} min, mean ${minutes(Math.round(mean(attempts)))} min, p90 ${minutes(quantile(attempts, 0.9))} min, p25 ${minutes(quantile(attempts, 0.25))} min`,
  );
  record(
    "verify minutes across the window",
    minutes(attempts.reduce((total, ms) => total + ms, 0)),
  );
  record(
    "cycle ms (createdAt → updatedAt)",
    `n=${cycles.length}, median ${minutes(median(cycles))} min, p25 ${minutes(quantile(cycles, 0.25))} min, p75 ${minutes(quantile(cycles, 0.75))} min`,
  );
  record(
    "verify share of the cycle",
    `median ${percent(median(perRunVerifyShares))}, p90 ${percent(quantile(perRunVerifyShares, 0.9))}`,
  );
  record(
    "verify share of recorded stage time",
    `median ${percent(median(verifyShares))}, p90 ${percent(quantile(verifyShares, 0.9))}`,
  );
  record(
    "recorded stage time share of the cycle",
    `median ${percent(median(spentShares))}, p90 ${percent(quantile(spentShares, 0.9))}`,
  );
  record(
    "verify logs",
    `${records.reduce((total, row) => total + row.verdicts.length, 0)} in ${records.filter((row) => row.verdicts.length > 0).length} runs`,
  );
  record(
    "PASS lines by gate",
    [...passes]
      .sort((left, right) => right[1] - left[1])
      .map(([gate, count]) => `${gate} ${count}`)
      .join(", "),
  );
  record(
    "FAIL lines by gate",
    failures.size === 0
      ? "none"
      : [...failures]
          .sort((left, right) => right[1] - left[1])
          .map(([gate, count]) => `${gate} ${count}`)
          .join(", "),
  );
  record(
    "runs with a recorded diff",
    `${records.filter((row) => row.changed).length} of ${records.length}`,
  );

  console.log(lines.join("\n"));
};

process.exitCode = main();
