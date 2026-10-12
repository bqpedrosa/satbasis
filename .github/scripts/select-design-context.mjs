import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const REPO_ROOT = process.argv[2] ?? ".";
const BUDGET = Number(process.argv[3] ?? 2500);

const toPosix = (value) => value.split("\\").join("/");
const relative = (value) =>
  toPosix(value)
    .replace(`${toPosix(REPO_ROOT)}/`, "")
    .replace(/^\.\//, "");

const firstHeading = (path) => {
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (line.startsWith("# ")) {
      return line.slice(2).trim();
    }
  }
  return relative(path);
};

const listMarkdown = (dir) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((name) => name.endsWith(".md"))
        .sort()
        .map((name) => join(dir, name))
    : [];

const intent = readFileSync(0, "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean);

const documents = [];

const ADR_INDEX_PATH = join(REPO_ROOT, "docs/design/adr/README.md");
const adrIndex = readFileSync(ADR_INDEX_PATH, "utf8");

for (const line of adrIndex.split("\n")) {
  const match = line.match(/^\|\s*\[(\d{4})\]\(([^)]+)\)\s*\|\s*(.+?)\s*\|$/);
  if (match) {
    documents.push({
      kind: "adr",
      id: match[1],
      path: `docs/design/adr/${match[2]}`,
      title: match[3],
    });
  }
}

for (const path of listMarkdown(join(REPO_ROOT, "docs/design"))) {
  if (relative(path).startsWith("docs/design/adr/")) {
    continue;
  }
  documents.push({
    kind: "spec",
    path: relative(path),
    title: firstHeading(path),
  });
}

for (const path of listMarkdown(join(REPO_ROOT, "docs/design/field-lists"))) {
  documents.push({
    kind: "spec",
    path: relative(path),
    title: firstHeading(path),
  });
}

const changed = new Set(intent);

for (const file of intent) {
  if (!file.startsWith("docs/design/") || !file.endsWith(".md")) {
    continue;
  }
  if (documents.some((document) => document.path === file)) {
    continue;
  }
  const name = file.slice("docs/design/adr/".length);
  const adrMatch = file.startsWith("docs/design/adr/")
    ? name.match(/^(\d{4})-/)
    : null;
  if (adrMatch) {
    documents.push({
      kind: "adr",
      id: adrMatch[1],
      path: file,
      title: "(added in this diff)",
    });
  } else if (!file.startsWith("docs/design/adr/")) {
    const full = join(REPO_ROOT, file);
    documents.push({
      kind: "spec",
      path: file,
      title: existsSync(full) ? firstHeading(full) : file,
    });
  }
}

const STOP_TOKENS = new Set([
  "and",
  "app",
  "apps",
  "data",
  "for",
  "index",
  "lib",
  "main",
  "new",
  "packages",
  "src",
  "test",
  "tests",
  "type",
  "types",
  "util",
  "utils",
  "with",
]);

const tokens = new Set();

for (const file of intent) {
  for (const part of file.toLowerCase().split(/[/._-]+/)) {
    if (part.length >= 3 && !STOP_TOKENS.has(part) && !/^\d+$/.test(part)) {
      tokens.add(part);
    }
  }
}

for (const document of documents) {
  const full = join(REPO_ROOT, document.path);
  const body = existsSync(full) ? readFileSync(full, "utf8") : "";
  document.body = body;
  document.text = `${document.title} ${document.path} ${body}`.toLowerCase();
  document.pinned = document.path === "docs/design/glossary.md";
  document.edited = changed.has(document.path);
  document.lines = body.split("\n").length;
}

const frequency = new Map();

for (const token of tokens) {
  let count = 0;
  for (const document of documents) {
    if (document.text.includes(token)) {
      count += 1;
    }
  }
  frequency.set(token, count);
}

for (const document of documents) {
  let score = 0;
  for (const token of tokens) {
    if (document.text.includes(token)) {
      score += 1 / Math.max(frequency.get(token) ?? 1, 1);
    }
  }
  document.score = score;
}

const ordered = documents
  .slice()
  .sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      b.score - a.score ||
      a.path.localeCompare(b.path),
  );

const selected = ordered.filter((document) => document.pinned);
let used = selected.reduce((total, document) => total + document.lines, 0);
const omitted = [];

for (const document of ordered) {
  if (document.pinned) {
    continue;
  }
  if (used + document.lines > BUDGET) {
    omitted.push(document);
    continue;
  }
  selected.push(document);
  used += document.lines;
}

const rank = new Map(selected.map((document, index) => [document.path, index]));
const byRank = (a, b) => rank.get(a.path) - rank.get(b.path);
const adrs = selected
  .filter((document) => document.kind === "adr")
  .sort(byRank);
const specs = selected
  .filter((document) => document.kind === "spec")
  .sort(byRank);
const edited = selected.filter((document) => document.edited).sort(byRank);

const out = [
  "Design context for this diff, in two kinds of authority.",
  "",
  "Architecture decision records are accepted decisions. They are append-only: an accepted record is never edited in place, and a later decision supersedes it with a new record that names it. Cite one as ADR-NNNN.",
  "",
  "Specification documents are the current specification: what the system is meant to do now, including per-field semantics. A specification is updated as the system changes. Cite one by its path.",
  "",
  "Both are authority for what the code must do. Where a specification and a decision record disagree, the specification is current and the record explains why.",
];

if (edited.length > 0) {
  out.push(
    "",
    "## Changed in this diff",
    "",
    edited.map((document) => `- ${document.path}`).join("\n"),
    "",
    "An accepted decision record is never edited in place: supersede it with a new record that names it. A specification document changing in the same diff as the code that depends on it is how a specification is quietly rewritten to match the code, so check which came first.",
  );
}

if (adrs.length > 0) {
  out.push(
    "",
    "## Architecture decision records",
    "",
    "### Index",
    "",
    adrIndex.trim(),
  );
  for (const document of adrs) {
    out.push(
      "",
      `### ADR-${document.id}: ${document.title}`,
      "",
      document.path,
      "",
      document.body.trim(),
    );
  }
}

if (specs.length > 0) {
  out.push("", "## Specification documents");
  for (const document of specs) {
    out.push(
      "",
      `### ${document.path}: ${document.title}`,
      "",
      document.body.trim(),
    );
  }
}

if (omitted.length > 0) {
  out.push(
    "",
    "## Not supplied",
    "",
    omitted.map((document) => `- ${document.path}`).join("\n"),
    "",
    "These documents are omitted to stay inside the prompt budget. Do not report against a document that is not supplied.",
  );
}

console.log(out.join("\n"));
