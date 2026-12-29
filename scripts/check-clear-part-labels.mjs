#!/usr/bin/env node

// The delete-all report names every part it removed from Settings.danger.removed.*,
// so every member of LocalDataClearPart needs a non-empty
// Settings.danger.removed.<part> string in apps/web/messages/en.json, and every
// direct child of that group must name a member; a part with no label and a
// label no part names each fail with the unpaired name and the catalogue it was
// read from. Both sides are derived from the tree — the members out of
// apps/web/src/lib/local-data.ts, the labels out of that one catalogue — and
// this file names neither list.
//
// What it cannot see: the siblings of `removed` under `Settings.danger`, which
// neither satisfy a part nor count as a label no part names; a second locale
// catalogue, because `LOCALES` ships `en` alone (§7.5); and anything about the
// copy's wording. An input it cannot read, a declaration it cannot find, and a
// member that is not a bare string literal all fail closed rather than passing,
// because a check that compared two empty sets would read exactly like a rule
// that passes (`docs/agents/adr/0011-an-oracle-runs-or-is-withdrawn.md`).
// `pnpm test:scripts` pins the shapes it accepts and rejects, and
// `pnpm check:clear-part-labels` runs it alone.

import { readFileSync } from "node:fs";

const UNION_PATH = "apps/web/src/lib/local-data.ts";
const CATALOGUE_PATH = "apps/web/messages/en.json";
const DECLARATION = /export\s+type\s+LocalDataClearPart\s*=/;
const MEMBER = /^"([^"\\\n]+)"$/;
const OPEN_BRACKETS = "([{";
const CLOSE_BRACKETS = ")]}";

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

const withoutComments = (source) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "))
    .replace(
      /(^|[^:])\/\/[^\n]*/g,
      (match, prefix) => prefix + " ".repeat(match.length - prefix.length),
    );

const unionBody = (text) => {
  const declaration = DECLARATION.exec(text);

  if (declaration === null) {
    return null;
  }

  const start = declaration.index + declaration[0].length;
  let depth = 0;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];

    if (OPEN_BRACKETS.includes(char)) {
      depth += 1;
    } else if (CLOSE_BRACKETS.includes(char)) {
      depth -= 1;
    } else if (char === ";" && depth === 0) {
      return text.slice(start, index);
    }
  }

  return null;
};

const readParts = () => {
  const source = read(UNION_PATH);

  if (source === null) {
    return { failure: `cannot read ${UNION_PATH}` };
  }

  const body = unionBody(withoutComments(source));

  if (body === null) {
    return {
      failure: `found no \`export type LocalDataClearPart = …;\` in ${UNION_PATH}`,
    };
  }

  const trimmed = body.trim().replace(/^\|/, "").replace(/\|$/, "").trim();

  if (trimmed === "") {
    return {
      failure: `${UNION_PATH} declares LocalDataClearPart with no member`,
    };
  }

  const members = trimmed.split("|").map((member) => member.trim());

  const parts = [];

  for (const member of members) {
    const match = MEMBER.exec(member);

    if (match === null) {
      return {
        failure: `member \`${member}\` of LocalDataClearPart in ${UNION_PATH} is not a bare double-quoted string literal`,
      };
    }

    parts.push(match[1]);
  }

  return { parts };
};

const readCatalogue = () => {
  const source = read(CATALOGUE_PATH);

  if (source === null) {
    return { failure: `cannot read ${CATALOGUE_PATH}` };
  }

  let catalogue;

  try {
    catalogue = JSON.parse(source);
  } catch (error) {
    return { failure: `${CATALOGUE_PATH} is not JSON: ${error.message}` };
  }

  const removed = catalogue?.Settings?.danger?.removed;

  if (
    removed === null ||
    typeof removed !== "object" ||
    Array.isArray(removed)
  ) {
    return {
      failure: `found no Settings.danger.removed object in ${CATALOGUE_PATH}`,
    };
  }

  return { removed };
};

const union = readParts();
const catalogue = readCatalogue();
const failures = [union.failure, catalogue.failure].filter(
  (failure) => failure !== undefined,
);

if (failures.length > 0) {
  for (const failure of failures) {
    process.stderr.write(`clear-part-labels: ${failure}\n`);
  }

  process.stderr.write(
    "\nclear-part-labels: could not read every input, so nothing was compared\n",
  );
  process.exit(1);
}

const { parts } = union;
const { removed } = catalogue;
const violations = [];

for (const part of parts) {
  const label = removed[part];

  if (typeof label !== "string" || label.length === 0) {
    violations.push(
      `${part} has no label at Settings.danger.removed.${part} in ${CATALOGUE_PATH}`,
    );
  }
}

for (const label of Object.keys(removed)) {
  if (!parts.includes(label)) {
    violations.push(
      `Settings.danger.removed.${label} in ${CATALOGUE_PATH} names no part of LocalDataClearPart`,
    );
  }
}

if (violations.length > 0) {
  for (const violation of violations) {
    process.stderr.write(`clear-part-labels: ${violation}\n`);
  }

  process.stderr.write(
    `\nclear-part-labels: ${violations.length} violation(s)\n`,
  );
  process.exit(1);
}

process.stdout.write(
  `clear-part-labels: checked ${parts.length} part(s), every one has a label at Settings.danger.removed\n`,
);
