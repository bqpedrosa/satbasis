import { readFileSync } from "node:fs";

const [reportPath, verdictPath, expectedPath] = process.argv.slice(2);

const report = readFileSync(reportPath, "utf8")
  .toLowerCase()
  .replace(/§\s+/g, "§");
const verdict = Object.fromEntries(
  readFileSync(verdictPath, "utf8")
    .trim()
    .split("\n")
    .map((line) => {
      const [key, value] = line.split("=");
      return [key.toLowerCase(), Number(value)];
    }),
);
const expected = JSON.parse(readFileSync(expectedPath, "utf8"));

const failures = [];

for (const standard of expected.standards ?? []) {
  if (!report.includes(standard.toLowerCase())) {
    failures.push(`missing standards citation: ${standard}`);
  }
}

for (const item of expected.spec ?? []) {
  const needles = item.any ?? [item.name];
  if (!needles.some((needle) => report.includes(needle.toLowerCase()))) {
    failures.push(
      `missing spec finding: ${item.name} (expected one of: ${needles.join(", ")})`,
    );
  }
}

const warnings = [];

for (const item of expected.optional ?? []) {
  const needles = item.any ?? [item.name];
  if (!needles.some((needle) => report.includes(needle.toLowerCase()))) {
    warnings.push(`optional finding not reported: ${item.name}`);
  }
}

const hard = verdict.hard ?? 0;
const judgement = verdict.judgement ?? 0;
const spec = verdict.spec ?? 0;

if (hard < (expected.minHard ?? 0)) {
  failures.push(`hard=${hard} is below minHard=${expected.minHard}`);
}
if (spec < (expected.minSpec ?? 0)) {
  failures.push(`spec=${spec} is below minSpec=${expected.minSpec}`);
}
if (expected.maxHard !== undefined && hard > expected.maxHard) {
  failures.push(`hard=${hard} exceeds maxHard=${expected.maxHard}`);
}
if (expected.maxSpec !== undefined && spec > expected.maxSpec) {
  failures.push(`spec=${spec} exceeds maxSpec=${expected.maxSpec}`);
}
if (expected.maxJudgement !== undefined && judgement > expected.maxJudgement) {
  failures.push(
    `judgement=${judgement} exceeds maxJudgement=${expected.maxJudgement}`,
  );
}

console.log(
  `Verdict: hard=${hard} judgement=${verdict.judgement ?? 0} spec=${spec}`,
);

for (const warning of warnings) {
  console.error(`::warning::${warning}`);
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`::error::${failure}`);
  }
  console.error(`Eval failed: ${failures.length} unmet expectation(s).`);
  process.exit(1);
}

console.log(
  `Eval passed: ${(expected.standards ?? []).length} standards citations and ${(expected.spec ?? []).length} spec findings present.`,
);
