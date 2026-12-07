#!/usr/bin/env node
// Validates the oracle every section of a standards document declares: the line
// that names what decides whether the rule is honoured.
//
// The vocabulary is small, and this check is what makes it a fact rather than
// prose. An `Oracle:` line is valid only when it reads one of:
//
//     review      a person, or the review stage, decides it against the diff
//     —           nothing decides it but a person reading it
//     a command   a `pnpm <script>` present in the root `package.json`, or a
//                 `node scripts/<file>.mjs` that is on disk (the bare path
//                 `scripts/<file>.mjs` reads the same way)
//     a tool      one named in `TOOLS` below, each mapped to the gate that runs
//                 it, so an entry there is a claim that breaking the rule
//                 reddens something. A tool no gate runs is not an oracle.
//
// A `held by:` marker on a heading is read by the same rule, because it is the
// oracle a stage acts on: the section it marks is not handed at all, so a
// marker whose tool is not run withholds a rule from every stage and decides it
// with nothing. That is worse than no marker.
//
// The first word is what is read, and not the whole line. `Oracle: process` was
// legal for as long as nothing read it, and a hand-written scan searching for
// the word found `process` inside `Semgrep (zk-sats.no-raw-process-env)` and
// missed `Biome style/noEnum` for its capital B (#512). Anything that reads a
// value as a substring misreads it; the sections a marker holds need the gate,
// not the word.
//
// The documents are the ones `factory.toml`'s `[standards] documents` names,
// read exactly as `check-standards-window.mjs` reads them: an oracle on a
// section a stage is handed is the one that matters.
//
//   node scripts/check-standards-oracles.mjs

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseStandardsConfig } from "./check-standards-window.mjs";

const CONFIG_PATH = "factory.toml";
const PACKAGE_PATH = "package.json";

// Each entry names the gate that runs the tool. Biome is `pnpm lint`, whose
// first step is `biome check --error-on-warnings .`; Semgrep is
// `scripts/security.mjs` and `.github/workflows/security.yml`, which is weekly
// and late, so a breach of §5.2 or §5.5 lands green; Vitest is `pnpm test:unit`
// and Playwright `pnpm test:integration`, which is `playwright test` in
// `apps/web`; knip is `pnpm check:dead-exports`.
const TOOLS = new Map([
  ["Biome", "`pnpm lint`"],
  ["Semgrep", "`scripts/security.mjs` and `.github/workflows/security.yml`"],
  ["Playwright", "`pnpm test:integration`"],
  ["Vitest", "`pnpm test:unit`"],
  ["knip", "`pnpm check:dead-exports`"],
]);

const HEADING = /^#{1,6}\s/;
const ORACLE = /^Oracle:\s*(.*)$/;
const MARKER = /\s*[—–-]?\s*\(?held by:\s*(.*?)\)?\s*$/i;
const REVIEW = /^review\b/;
const NOTHING = /^[—–-]+$/;
const SCRIPT_PATH = /^scripts\/[\w./-]+\.mjs$/;
const NO_SCRIPT_PATH = /^node$/;
const TRAILING = /[`.,;:)\]]+$/;
const LEADING = /^`+/;

const REMEDY = `name \`review\`, \`—\`, a \`pnpm <script>\` in ${PACKAGE_PATH}, a \`node scripts/<file>.mjs\` on disk, or one of ${[...TOOLS.keys()].join(", ")}`;

/** A word as the value spells it: a markdown backtick is punctuation, and so is
 * the full stop that ends the sentence the oracle was written in. */
const word = (text) => text.replace(LEADING, "").replace(TRAILING, "");

/** Whether a value names something that decides the rule. The first word is the
 * whole reading: `pnpm` and `node` are commands whose second word is what has to
 * exist, and every other form stands on the word it opens with. */
export const oracleIsKnown = (value, { scripts, exists }) => {
  const [first = "", second = ""] = value.trim().split(/\s+/).map(word);

  if (REVIEW.test(first) || NOTHING.test(first) || TOOLS.has(first)) {
    return true;
  }

  if (NO_SCRIPT_PATH.test(first)) {
    return SCRIPT_PATH.test(second) && exists(second);
  }

  if (first === "pnpm") {
    return scripts.has(second);
  }

  return SCRIPT_PATH.test(first) && exists(first);
};

/** The heading without its hashes and without the marker: what the section is
 * called when a failure has to name it. */
const headingTitle = (line) => {
  const marker = MARKER.exec(line);
  const text = marker === null ? line : line.slice(0, marker.index);

  return text.replace(/^#{1,6}\s*/, "").trim();
};

/** Every oracle one document declares, and every one of them the vocabulary does
 * not know. The section named is the heading above the line, or the document's
 * opening when a value sits before the first heading. */
export const scanDocument = (document, source, context) => {
  const findings = [];
  let section = "the lines before its first heading";
  let oracles = 0;
  let markers = 0;

  for (const line of source.split(/\r?\n/)) {
    if (HEADING.test(line)) {
      section = headingTitle(line);

      const marker = MARKER.exec(line);

      if (marker !== null) {
        markers += 1;

        const value = marker[1].trim();

        if (!oracleIsKnown(value, context)) {
          findings.push(
            `${document}, section "${section}", marks its heading \`held by: ${value}\`, which names no gate and no reviewer: ${REMEDY}`,
          );
        }
      }

      continue;
    }

    const oracle = ORACLE.exec(line);

    if (oracle === null) {
      continue;
    }

    oracles += 1;

    const value = oracle[1].trim();

    if (!oracleIsKnown(value, context)) {
      findings.push(
        `${document}, section "${section}", declares \`Oracle: ${value}\`, which names no gate and no reviewer: ${REMEDY}`,
      );
    }
  }

  return { oracles, markers, findings };
};

const finish = (failures, success) => {
  for (const failure of failures) {
    console.error(`::error::${failure}`);
  }

  if (failures.length > 0) {
    process.exit(1);
  }

  console.log(success);
};

const main = () => {
  let source;

  try {
    source = readFileSync(CONFIG_PATH, "utf8");
  } catch {
    finish(
      [
        `cannot read ${CONFIG_PATH}, which is where [standards] names its documents`,
      ],
      "",
    );
  }

  const { error, documents } = parseStandardsConfig(source);

  if (error !== undefined) {
    finish([error], "");
  }

  let manifest;

  try {
    manifest = JSON.parse(readFileSync(PACKAGE_PATH, "utf8"));
  } catch {
    finish(
      [
        `cannot read ${PACKAGE_PATH}, which is where a \`pnpm <script>\` oracle is looked up`,
      ],
      "",
    );
  }

  const context = {
    scripts: new Set(Object.keys(manifest.scripts ?? {})),
    exists: existsSync,
  };
  const findings = [];
  const summaries = [];

  for (const document of documents) {
    let content;

    try {
      content = readFileSync(document, "utf8");
    } catch {
      finish(
        [`${document} is named by [standards] documents and cannot be read`],
        "",
      );
    }

    const {
      oracles,
      markers,
      findings: documentFindings,
    } = scanDocument(document, content, context);

    findings.push(...documentFindings);
    summaries.push(
      `${document} names ${oracles} Oracle line(s) and ${markers} held-by marker(s)`,
    );
  }

  finish(
    findings,
    `standards-oracles: ${summaries.join("; ")}, every one naming a gate, a review or a person.`,
  );
};

const invoked =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invoked) {
  main();
}
