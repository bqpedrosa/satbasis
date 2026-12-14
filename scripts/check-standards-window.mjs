#!/usr/bin/env node
// Shipped by `factory init` (ADR-0327). Enforces the [standards] window
// `factory.toml` declares: how many lines of each standards document the
// engine hands a stage, once the sections a command already decides are
// taken out of the count.
//
// The arithmetic is the engine's contract, mirrored rather than improved
// (`src/standards.ts`; ADR-0072, ADR-0084, ADR-0090). A check that answers a
// different number than the run reports is worse than no check at all: it
// says the window is fine while a stage is reading half of the standard.
//
//   The marker ends the heading, optionally after a dash or inside parentheses.
//   A section whose heading carries it names the command that decides it, so it
//   costs a stage no line: the whole section, from that heading to the next one,
//   is not handed at all. Its opposite — `held by: —` — declares a rule nothing
//   holds: the section is handed as if it carried no marker, and only the marker
//   goes. A heading with no marker is handed whole.
//
//   Sections split at any line matching `^#{1,6}\s`, and the split does not
//   track code fences: a `# comment` inside a fenced block starts a section
//   exactly as a heading would. Marking the fence's line holds the lines below
//   it, which is the engine's behaviour and not something to correct here.
//
//   The window is applied after the held sections are gone, per document.
//
// A document longer than the window is not an error the engine raises: it hands
// the first `lines` of it and withholds the rest, with a note telling the stage
// to read the file itself. This is the check that goes red for it.
//
//   node scripts/check-standards-window.mjs

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CONFIG_PATH = "factory.toml";
const DEFAULT_LINES = 500;

const TABLE_HEADER = /^\[([^[\]\n]+)\]\s*$/;
const DOCUMENTS_KEY = /^documents\s*=/m;
const DOCUMENTS = /^documents\s*=\s*\[([\s\S]*?)\]/m;
const LINES_KEY = /^lines\s*=/m;
const LINES = /^lines\s*=\s*(\d+)\s*$/m;
const STRING = /"([^"\n]*)"/g;

const HEADING = /^#{1,6}\s/;
const HELD_BY = /\s*[—–-]?\s*\(?held by:\s*(.*?)\)?\s*$/i;
const NO_ORACLE = /^[—–-]+$/;

const REMEDIES =
  "raise [standards] lines in " +
  CONFIG_PATH +
  ", or mark a section a command entirely decides (its heading ends `held by: <command>`) so the window is handed back - rare, because most sections carry a rule a person still decides.";

const read = (path) => readFileSync(path, "utf8");

/** A `#` comment ends at the line it is on, and one inside a quoted string is
 * part of the string, because a document path may carry one. */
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

/** The body of the one table this check reads. Every other table is left
 * untouched: what a `[review]` risk path says is not this check's business. */
const standardsTable = (source) => {
  const lines = source.split(/\r?\n/).map(stripComment);
  const start = lines.findIndex(
    (line) => TABLE_HEADER.exec(line)?.[1].trim() === "standards",
  );

  if (start === -1) {
    return null;
  }

  const body = [];

  for (const line of lines.slice(start + 1)) {
    if (TABLE_HEADER.test(line)) {
      break;
    }

    body.push(line);
  }

  return body.join("\n");
};

/** `documents` as the engine reads it (an array of paths), and `lines` as the
 * engine defaults it (500 when the table says nothing). A key this check cannot
 * read fails closed rather than falling back to the default: a document it
 * silently stopped checking is the withholding it exists to report. */
export const parseStandardsConfig = (source) => {
  const table = standardsTable(source);

  if (table === null) {
    return { error: `${CONFIG_PATH} has no [standards] table to read` };
  }

  const documents = DOCUMENTS.exec(table);

  if (documents === null) {
    if (DOCUMENTS_KEY.test(table)) {
      return {
        error: `${CONFIG_PATH}'s [standards] documents is not an array this check can read`,
      };
    }

    return {
      error: `${CONFIG_PATH}'s [standards] table declares no documents array`,
    };
  }

  const paths = [...documents[1].matchAll(STRING)].map((match) => match[1]);

  if (paths.length === 0) {
    return {
      error: `${CONFIG_PATH}'s [standards] documents array names no document`,
    };
  }

  const limit = LINES.exec(table);

  if (limit === null) {
    if (LINES_KEY.test(table)) {
      return {
        error: `${CONFIG_PATH}'s [standards] lines is not a whole number of lines`,
      };
    }

    return { documents: paths, lines: DEFAULT_LINES };
  }

  const lines = Number(limit[1]);

  if (!Number.isInteger(lines) || lines <= 0) {
    return {
      error: `${CONFIG_PATH}'s [standards] lines must be greater than zero`,
    };
  }

  return { documents: paths, lines };
};

/** The lines before a document's first heading are a section with none. */
const splitSections = (input) => {
  const sections = [];
  let current = { body: [] };

  for (const line of input) {
    if (HEADING.test(line)) {
      sections.push(current);
      current = { heading: line, body: [] };
    } else {
      current.body.push(line);
    }
  }

  sections.push(current);

  return sections.filter(
    (section) => section.heading !== undefined || section.body.length > 0,
  );
};

/** The lines of one document a stage is handed, and how many sections a command
 * decides instead. The marker is stripped either way. */
export const handSections = (input) => {
  const lines = [];
  let held = 0;

  for (const { heading, body } of splitSections(input)) {
    if (heading !== undefined) {
      const marker = HELD_BY.exec(heading);
      const oracle = (marker?.[1] ?? "").trim();

      if (marker !== null && oracle !== "" && !NO_ORACLE.test(oracle)) {
        held += 1;
        continue;
      }

      lines.push(marker === null ? heading : heading.slice(0, marker.index));
    }

    lines.push(...body);
  }

  while (lines[0] === "") {
    lines.shift();
  }

  while (lines.at(-1) === "") {
    lines.pop();
  }

  return { lines, held };
};

/** What each standards document costs a stage: the lines it hands under the
 * window, the lines the window withholds after that, and the sections a command
 * decides instead. The reader is a parameter so the arithmetic can be shown from
 * a fixture without a tree behind it. */
export const standardsWindow = (standards, readDocument = read) =>
  standards.documents.map((document) => {
    let content;

    try {
      content = readDocument(document);
    } catch {
      return {
        document,
        lines: 0,
        handed: 0,
        withheld: 0,
        held: 0,
        missing: true,
      };
    }

    const { lines, held } = handSections(content.trim().split(/\r?\n/));
    const handed = lines.slice(0, standards.lines).length;

    return {
      document,
      lines: lines.length,
      handed,
      withheld: lines.length - handed,
      held,
      missing: false,
    };
  });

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
    source = read(CONFIG_PATH);
  } catch {
    finish(
      [`cannot read ${CONFIG_PATH}, which is where the window is declared`],
      "",
    );
  }

  const { error, documents, lines } = parseStandardsConfig(source);

  if (error !== undefined) {
    finish([error], "");
  }

  const rows = standardsWindow({ documents, lines });
  const failures = [];

  for (const row of rows) {
    if (row.missing) {
      finish(
        [
          `${row.document} is named by [standards] documents and cannot be read`,
        ],
        "",
      );
    }

    if (row.withheld > 0) {
      failures.push(
        `${row.document} hands ${row.handed} of its ${row.lines} line(s) under a window of ${lines}, so ${row.withheld} are withheld from every stage: ${REMEDIES}`,
      );
    }
  }

  const summary = rows
    .map(
      (row) =>
        `${row.document} hands ${row.handed} of ${row.lines} line(s), ${row.held} held by a check`,
    )
    .join("; ");

  finish(
    failures,
    `standards-window: ${summary}. Window ${lines}, nothing withheld.`,
  );
};

// `import.meta.main` reads better and is Node 22.18's, which nothing here
// declares. Below it the property is undefined, so the guard would skip every
// line and exit 0 having printed nothing — the silence this file exists to end.
const invoked =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invoked) {
  main();
}
