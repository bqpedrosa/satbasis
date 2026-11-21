import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { checkHeader } from "./lib/commit-message.mjs";

const SOURCE_PATHS = [
  /^apps\/[^/]+\/src\//,
  /^packages\/[^/]+\/src\//,
  /^scripts\//,
];

const CRITERIA_HEADING = /^#{2,}\s*(acceptance criteria|requirements)\s*$/i;
const HEADING = /^#{1,}\s/;
const CRITERIA_ITEM = /^\s*[-*]\s*\[[ xX]\]\s*\S/;

const jsonPath = process.argv[2];

const data = jsonPath
  ? JSON.parse(readFileSync(jsonPath, "utf8"))
  : JSON.parse(
      execFileSync("gh", ["pr", "view", "--json", "title,body,files"], {
        encoding: "utf8",
      }),
    );

const title = data.title ?? "";
const body = data.body ?? "";
const files = (data.files ?? []).map((entry) => entry.path);
const failures = [];

for (const problem of checkHeader(title)) {
  failures.push(`the title ${problem}`);
}

const touchesSource = files.some((file) =>
  SOURCE_PATHS.some((pattern) => pattern.test(file)),
);

if (touchesSource) {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  let inside = false;
  let items = 0;

  for (const line of lines) {
    if (CRITERIA_HEADING.test(line)) {
      inside = true;
      continue;
    }
    if (inside && HEADING.test(line)) {
      inside = false;
    }
    if (inside && CRITERIA_ITEM.test(line)) {
      items += 1;
    }
  }

  if (items === 0) {
    failures.push(
      "the description states no acceptance criteria, and this change touches source. Fill in the Acceptance criteria section of the pull request template. The review's Spec axis is judged against the description, so criteria that stay on the issue are not enforced.",
    );
  }
}

for (const failure of failures) {
  console.error(`::error::${failure}`);
}

if (failures.length > 0) {
  process.exit(1);
}

console.log(
  "Pull request title and description conform" +
    (touchesSource
      ? ", with acceptance criteria."
      : ". No source file changed, so no criteria are required."),
);
