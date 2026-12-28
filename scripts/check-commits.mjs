#!/usr/bin/env node
// Shipped by `factory init` (ADR-0327). The commit-message check a fresh
// project's `commands.commitCheck` wires at the implement gate (ADR-0319):
// `--stdin` judges one subject the way that gate hands it over, and a range
// argument judges the commits in `<base>..<head>` — the base branch
// `factory.toml` names, `main` until the project states one.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { checkMessage, DEPENDENCY_BOT } from "./lib/commit-message.mjs";

const PROBLEM = "::error::";
const PR_TITLE = "pr-title.txt";

const signoffPolicy = () => {
  let source;
  try {
    source = readFileSync("factory.toml", "utf8");
  } catch {
    return false;
  }
  let section = "";
  let signoff = false;
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const header = /^\[\s*([^\]]+?)\s*\](?:\s*#.*)?$/.exec(line);
    if (header !== null) {
      section = header[1];
      continue;
    }
    if (section !== "commit") continue;
    const match = /^signoff\s*=\s*(true|false)\s*(?:#.*)?$/.exec(line);
    if (match !== null) signoff = match[1] === "true";
  }
  return signoff;
};

const arg = process.argv[2];

if (arg === "--stdin") {
  const artifactPath = process.argv[3];
  const artifact =
    artifactPath === undefined
      ? process.env.FACTORY_COMMIT_ARTIFACT
      : basename(artifactPath);
  const signoff = signoffPolicy() && artifact !== PR_TITLE;
  const { hard, soft } = checkMessage(readFileSync(0, "utf8"), { signoff });
  for (const problem of hard) {
    console.error(`${PROBLEM}commit message: ${problem}`);
  }
  for (const problem of soft) {
    console.warn(`::warning::commit message: ${problem}`);
  }
  if (hard.length > 0) {
    process.exit(1);
  }
  console.log("Commit message conforms to the commit-message contract.");
  process.exit(0);
}

const baseBranch = () => {
  try {
    const config = readFileSync("factory.toml", "utf8");
    return /^baseBranch\s*=\s*"([^"]+)"/m.exec(config)?.[1] ?? "main";
  } catch {
    return "main";
  }
};

const range = arg ?? `origin/${baseBranch()}..HEAD`;

let log;
try {
  log = execFileSync(
    "git",
    ["log", "-z", "--format=%H%x1f%an%x1f%ae%x1f%B", range],
    { encoding: "utf8" },
  );
} catch (error) {
  console.error(
    PROBLEM +
      "cannot read the commits in " +
      range +
      ": " +
      String(error.message).split("\n")[0],
  );
  console.error(
    "A shallow clone needs fetch-depth: 0 to compare against a base commit.",
  );
  process.exit(1);
}

const entries = log.split("\u0000").filter((entry) => entry.trim() !== "");

const policy = signoffPolicy();
let checked = 0;
let skipped = 0;
let warnings = 0;
const advisory = [];
const failures = [];

for (const entry of entries) {
  const fields = entry.split("\u001f");
  const hash = fields[0] ?? "";
  const author = fields[1] ?? "";
  const email = fields[2] ?? "";
  const message = fields.slice(3).join("\u001f");
  const subject = message.split("\n")[0] ?? "";

  const isExempt =
    subject.startsWith("Merge ") ||
    subject.startsWith("Revert ") ||
    DEPENDENCY_BOT.test(`${author} ${email}`);

  if (isExempt) {
    skipped += 1;
    continue;
  }

  checked += 1;
  const { hard, soft } = checkMessage(message, { signoff: policy });
  warnings += soft.length;
  for (const problem of soft) {
    advisory.push(`${hash.slice(0, 8)} ${subject}: ${problem}`);
  }
  if (hard.length > 0) {
    failures.push({ hash: hash.slice(0, 8), subject, problems: hard });
  }
}

for (const line of advisory) {
  console.log(line);
}

for (const failure of failures) {
  for (const problem of failure.problems) {
    console.error(`${PROBLEM + failure.hash} ${failure.subject}: ${problem}`);
  }
}

if (failures.length > 0) {
  console.error(
    failures.length +
      " of " +
      checked +
      " commit(s) do not follow the commit-message contract. Amend them, or squash them into conforming ones.",
  );
  process.exit(1);
}

console.log(
  "Checked " +
    checked +
    " commit(s), skipped " +
    skipped +
    ", " +
    warnings +
    " body-wrap warning(s). No commit breaches the commit-message contract.",
);
