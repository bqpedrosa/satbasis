import { readFileSync } from "node:fs";

const codeownersPath = process.argv[2] ?? ".github/CODEOWNERS";

const matchSegment = (name, pattern) => {
  let n = 0;
  let p = 0;
  let star = -1;
  let mark = 0;

  while (n < name.length) {
    if (p < pattern.length && (pattern[p] === "?" || pattern[p] === name[n])) {
      n += 1;
      p += 1;
      continue;
    }
    if (p < pattern.length && pattern[p] === "*") {
      star = p;
      p += 1;
      mark = n;
      continue;
    }
    if (star >= 0) {
      p = star + 1;
      mark += 1;
      n = mark;
      continue;
    }
    return false;
  }

  while (p < pattern.length && pattern[p] === "*") {
    p += 1;
  }

  return p === pattern.length;
};

const isProtected = (file, pattern) => {
  let body = pattern;
  const anchored = body.startsWith("/");
  const directory = body.endsWith("/");

  if (anchored) {
    body = body.slice(1);
  }
  if (directory) {
    body = body.slice(0, -1);
  }

  const segments = body.split("/");
  const fileSegments = file.split("/");

  for (let i = 0; i + segments.length <= fileSegments.length; i += 1) {
    if (anchored && i !== 0) {
      break;
    }

    const window = fileSegments.slice(i, i + segments.length);
    let matched = true;

    for (let j = 0; j < segments.length; j += 1) {
      if (!matchSegment(window[j], segments[j])) {
        matched = false;
        break;
      }
    }

    if (matched) {
      return true;
    }
  }

  return false;
};

const patterns = [];

for (const rawLine of readFileSync(codeownersPath, "utf8").split("\n")) {
  const line = rawLine.replace(/#.*$/, "").trim();
  if (!line) {
    continue;
  }
  const pattern = line.split(/\s+/)[0];
  if (pattern === "*") {
    continue;
  }
  patterns.push(pattern);
}

const files = readFileSync(0, "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean);

const hits = [];

for (const file of files) {
  for (const pattern of patterns) {
    if (isProtected(file, pattern)) {
      hits.push([file, pattern]);
      break;
    }
  }
}

for (const [file, pattern] of hits) {
  console.log(`${file}\t${pattern}`);
}

process.exit(hits.length > 0 ? 1 : 0);
