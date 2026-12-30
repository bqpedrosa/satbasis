#!/usr/bin/env node
// Shipped by `factory init` (ADR-0327). Validates or regenerates a project's
// decision-record index from each numbered record's H1 title and header lines
// (`- Supersedes:` / `- Amends:`, comma-separated `ADR-NNNN` values), emitting
// one linked row per record plus relation tags (ADR-0367, ADR-0398).
// `- Corrected:` is the in-place correction trail and adds no relation tag.
//
//   node scripts/check-adr-index.mjs [--check | --write]
//     [--dir <record-directory>] [--index <index-file>]
//     [--legacy-through <NNNN>]
//
// The record directory comes from `factory.toml`'s `[design] adrDir` when the
// project declares one, and defaults to `docs/adr`; the index defaults to
// `<record-directory>/README.md`. `--check` is the default mode and exits
// non-zero on a missing or stale row for a post-legacy record. `--write`
// inserts or updates those rows and leaves every other byte untouched.
//
// Existing rows stay byte-for-byte untouched through the project's explicit
// legacy baseline: records numbered at or below `--legacy-through` are never
// regenerated, checked or added to the index. A project adopting this script
// sets its own baseline once, for example in its package script:
//
//   node scripts/check-adr-index.mjs --check --legacy-through 0397

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CONFIG_PATH = "factory.toml";
const DEFAULT_DIR = "docs/adr";
const RECORD_FILE = /^(\d{4})-.+\.md$/;
const H1 = /^#\s+(.+?)\s*$/;
const RELATION = /^-\s+(Supersedes|Amends):\s*(.*)$/;
const CORRECTED = /^-\s+Corrected:/;
const ADR_REF = /^ADR-\d{4}$/;
const ROW = /^\|\s*\[(\d{4})\]\([^)]+\)\s*\|/;
const SEPARATOR = /^\|\s*:?-{3,}:?\s*\|/;

const USAGE = `Usage: node scripts/check-adr-index.mjs [--check | --write] [--dir <record-directory>] [--index <index-file>] [--legacy-through <NNNN>]`;

const stripComment = (line) => {
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];

    if (quoted && char === "\\") {
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "#" && !quoted) {
      return line.slice(0, index);
    }
  }

  return line;
};

/** The record directory the project declares, `docs/adr` when it declares none. */
export const parseAdrDir = (source) => {
  const lines = source.split(/\r?\n/).map(stripComment);
  let inDesign = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const header = /^\[\s*([^\]]+?)\s*\]$/.exec(trimmed);

    if (header !== null) {
      inDesign = header[1].trim() === "design";
      continue;
    }

    if (!inDesign) {
      continue;
    }

    const match = /^adrDir\s*=\s*(.*)$/.exec(trimmed);

    if (match === null) {
      continue;
    }

    const quoted = /^"([^"\n]*)"$/.exec(match[1].trim());

    if (quoted !== null && quoted[1].trim() !== "") {
      return { dir: quoted[1] };
    }

    return {
      error: `${CONFIG_PATH} [design].adrDir is not a non-empty quoted path`,
    };
  }

  return { dir: DEFAULT_DIR };
};

/** One numbered record's H1 title and relation headers. */
export const parseRecord = (file, source) => {
  const lines = source.split(/\r?\n/);
  const errors = [];
  const titleAt = lines.findIndex((line) => H1.test(line));
  let title = "";

  if (titleAt === -1) {
    errors.push(`${file}: no H1 title`);
  } else {
    title = H1.exec(lines[titleAt])?.[1]?.trim() ?? "";

    if (title === "") {
      errors.push(`${file}: its H1 title is empty`);
    }
  }

  const supersedes = [];
  const amends = [];
  const from = titleAt === -1 ? 0 : titleAt + 1;

  for (const line of lines.slice(from)) {
    const trimmed = line.trim();

    if (trimmed === "" || CORRECTED.test(line)) {
      continue;
    }

    const relation = RELATION.exec(line);

    if (relation === null) {
      break;
    }

    const kind = relation[1];
    const value = relation[2].trim();
    const refs = value.split(",").map((part) => part.trim());

    if (value === "" || refs.some((ref) => !ADR_REF.test(ref))) {
      errors.push(
        `${file}: \`- ${kind}: ${value}\` must be a comma-separated list of ADR-NNNN values`,
      );
      continue;
    }

    if (kind === "Supersedes") {
      supersedes.push(...refs);
    } else {
      amends.push(...refs);
    }
  }

  return {
    number: RECORD_FILE.exec(file)?.[1] ?? "",
    file,
    title,
    supersedes,
    amends,
    errors,
  };
};

const escapeCell = (text) => text.replace(/\|/g, "\\|");

/** The relation tags a row carries, in the order the index has always written them. */
export const relationTags = ({ supersedes, amends }) => {
  const groups = [];

  if (supersedes.length > 0) {
    groups.push(`supersedes ${supersedes.join(", ")}`);
  }

  if (amends.length > 0) {
    groups.push(`amends ${amends.join(", ")}`);
  }

  return groups.length === 0 ? "" : ` — ${groups.join("; ")}`;
};

/** The one index row a record's own header generates. */
export const indexRow = (record) =>
  `| [${record.number}](${record.file}) | ${escapeCell(record.title)}${relationTags(record)} |`;

export const parseArgs = (argv) => {
  const options = {
    mode: "check",
    dir: undefined,
    index: undefined,
    legacyThrough: undefined,
    help: false,
  };
  let mode;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--check" || arg === "--write") {
      const chosen = arg.slice(2);

      if (mode !== undefined && mode !== chosen) {
        return { error: "choose one of --check or --write" };
      }

      mode = chosen;
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      options.help = true;
      continue;
    }

    const takes = {
      "--dir": "dir",
      "--index": "index",
      "--legacy-through": "legacyThrough",
    };

    if (Object.hasOwn(takes, arg)) {
      const value = argv[index + 1];

      if (value === undefined || value.startsWith("--")) {
        return { error: `${arg} needs a value` };
      }

      options[takes[arg]] = value;
      index += 1;
      continue;
    }

    return { error: `unknown argument: ${arg}` };
  }

  if (mode !== undefined) {
    options.mode = mode;
  }

  if (
    options.legacyThrough !== undefined &&
    !/^\d{4}$/.test(options.legacyThrough)
  ) {
    return {
      error: `--legacy-through must be a four-digit record number, got ${options.legacyThrough}`,
    };
  }

  return { options };
};

const lineText = (raw) => raw.replace(/\r?\n$/, "");

const rowNumber = (raw) => {
  const match = ROW.exec(lineText(raw));
  return match === null ? null : match[1];
};

const eolOf = (source) => (source.includes("\r\n") ? "\r\n" : "\n");

const fail = (messages) => ({
  status: 1,
  messages: messages.map((message) =>
    message.startsWith("::error::") ? message : `::error::${message}`,
  ),
});

const run = (argv, cwd = process.cwd()) => {
  const parsed = parseArgs(argv);

  if (parsed.error !== undefined) {
    return { status: 2, messages: [parsed.error] };
  }

  const { options } = parsed;

  if (options.help) {
    return { status: 0, messages: [USAGE] };
  }

  let dir = options.dir;

  if (dir === undefined) {
    const configPath = join(cwd, CONFIG_PATH);

    if (existsSync(configPath)) {
      let source;

      try {
        source = readFileSync(configPath, "utf8");
      } catch {
        return fail(`cannot read ${CONFIG_PATH}`);
      }

      const config = parseAdrDir(source);

      if (config.error !== undefined) {
        return fail(config.error);
      }

      dir = config.dir;
    } else {
      dir = DEFAULT_DIR;
    }
  }

  const index = options.index ?? join(dir, "README.md");
  const legacy =
    options.legacyThrough === undefined
      ? 0
      : Number.parseInt(options.legacyThrough, 10);
  const dirPath = resolve(cwd, dir);
  const indexPath = resolve(cwd, index);

  let names;

  try {
    names = readdirSync(dirPath);
  } catch {
    return fail(`cannot read record directory ${dir}`);
  }

  const files = names.filter((name) => RECORD_FILE.test(name)).sort();
  const records = [];
  const recordErrors = [];

  for (const name of files) {
    const number = Number.parseInt(RECORD_FILE.exec(name)?.[1] ?? "0", 10);

    if (number <= legacy) {
      continue;
    }

    let source;

    try {
      source = readFileSync(join(dirPath, name), "utf8");
    } catch {
      recordErrors.push(`${name}: cannot be read`);
      continue;
    }

    const record = parseRecord(name, source);

    if (record.errors.length > 0) {
      recordErrors.push(...record.errors);
      continue;
    }

    records.push(record);
  }

  let indexSource;

  try {
    indexSource = readFileSync(indexPath, "utf8");
  } catch {
    return fail(`cannot read decision index ${index}`);
  }

  const rawLines = indexSource.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const rows = [];

  rawLines.forEach((raw, at) => {
    const number = rowNumber(raw);

    if (number !== null) {
      rows.push({ number, at, text: lineText(raw) });
    }
  });

  if (options.mode === "check") {
    const findings = [...recordErrors];
    const byNumber = new Map();

    for (const row of rows) {
      const list = byNumber.get(row.number) ?? [];
      list.push(row);
      byNumber.set(row.number, list);
    }

    for (const record of records) {
      const expected = indexRow(record);
      const found = byNumber.get(record.number) ?? [];

      if (found.length === 0) {
        findings.push(
          `${record.file}: no index row in ${index} for ADR-${record.number}; expected: ${expected}`,
        );
      } else if (found.length > 1) {
        findings.push(
          `${record.file}: ADR-${record.number} has ${found.length} rows in ${index}; expected one: ${expected}`,
        );
      } else if (found[0].text !== expected) {
        findings.push(
          `${record.file}: stale index row in ${index} for ADR-${record.number}; expected: ${expected}`,
        );
      }
    }

    if (findings.length > 0) {
      return fail(findings);
    }

    const baseline =
      options.legacyThrough === undefined
        ? ""
        : ` (legacy through ${options.legacyThrough})`;

    return {
      status: 0,
      messages: [
        `adr-index: ${records.length} post-legacy record(s) match ${index}${baseline}.`,
      ],
    };
  }

  const findings = [...recordErrors];
  const positions = new Map();
  const next = [...rawLines];

  next.forEach((raw, at) => {
    const number = rowNumber(raw);

    if (number === null || Number.parseInt(number, 10) <= legacy) {
      return;
    }

    const list = positions.get(number) ?? [];
    list.push(at);
    positions.set(number, list);
  });

  let changed = 0;

  for (const record of records) {
    const found = positions.get(record.number) ?? [];

    if (found.length > 1) {
      findings.push(
        `${record.file}: ADR-${record.number} has ${found.length} rows in ${index}`,
      );
      continue;
    }

    if (found.length === 1) {
      const at = found[0];
      const raw = next[at];
      const text = lineText(raw);
      const ending = raw.slice(text.length);
      const expected = indexRow(record);

      if (text !== expected) {
        next[at] = `${expected}${ending}`;
        changed += 1;
      }
    }
  }

  if (findings.length > 0) {
    return fail(findings);
  }

  const eol = eolOf(indexSource);

  for (const record of [...records].sort(
    (left, right) =>
      Number.parseInt(left.number, 10) - Number.parseInt(right.number, 10),
  )) {
    if (next.some((raw) => rowNumber(raw) === record.number)) {
      continue;
    }

    const expected = indexRow(record);
    let at = -1;

    for (let index = 0; index < next.length; index += 1) {
      const number = rowNumber(next[index]);

      if (
        number !== null &&
        Number.parseInt(number, 10) > Number.parseInt(record.number, 10)
      ) {
        at = index;
        break;
      }
    }

    if (at === -1) {
      for (let index = next.length - 1; index >= 0; index -= 1) {
        if (rowNumber(next[index]) !== null) {
          at = index + 1;
          break;
        }
      }
    }

    if (at === -1) {
      for (let index = 0; index < next.length; index += 1) {
        if (SEPARATOR.test(lineText(next[index]))) {
          at = index + 1;
          break;
        }
      }
    }

    if (at === -1) {
      findings.push(
        `${index}: no decision table row or header to insert ADR-${record.number} into`,
      );
      continue;
    }

    if (at === next.length && next.length > 0) {
      const last = next[at - 1];

      if (!/\r?\n$/.test(last)) {
        next[at - 1] = `${last}${eol}`;
        next.push(expected);
      } else {
        next.push(`${expected}${eol}`);
      }
    } else {
      next.splice(at, 0, `${expected}${eol}`);
    }

    changed += 1;
  }

  if (findings.length > 0) {
    return fail(findings);
  }

  if (changed > 0) {
    writeFileSync(indexPath, next.join(""));
  }

  const baseline =
    options.legacyThrough === undefined
      ? ""
      : ` (legacy through ${options.legacyThrough})`;

  return {
    status: 0,
    messages: [
      changed === 0
        ? `adr-index: ${index} is up to date${baseline}.`
        : `adr-index: ${changed} row(s) updated in ${index}${baseline}.`,
    ],
  };
};

const invoked =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invoked) {
  const result = run(process.argv.slice(2));

  for (const message of result.messages) {
    if (result.status === 0) {
      console.log(message);
    } else {
      console.error(message);
    }
  }

  process.exit(result.status);
}
