#!/usr/bin/env node
// Enforces CONTRIBUTING.md 3.1: the title a landing carries on its commit, and
// the acceptance criteria a source-touching change owes.
//
// Two paths, because there are two landings (docs/design/adr/0064).
//
//   A pull request is read from `gh pr view`, and its criteria from the
//   description: a change no run certified has no ticket the review is handed.
//
//   A run's delivery is read from the run's own record. `.factory/runs/<id>/`
//   holds the description the landing publishes (`pr-body.md`), the subject its
//   commit carries (`pr-title.txt`), the diff the review judged (`diff.patch`)
//   and the ticket's number (`change.md`, written from `commands.change`). The
//   criteria come from that ticket, `gh issue view <number>`, because the
//   ticket is what the review's Spec axis is handed: `factory.toml`'s
//   `commands.change` is `gh issue view {ticket}`, so the ticket is where the
//   criteria must be for the review to read them.
//
// The description the delivery publishes is on disk before `validate` runs —
// the engine writes `pr-body.md` in the artifacts step and the pr stage's
// composition rewrites it if a repair left it stale — so nothing here reads the
// string `describeDelivered` builds in-process for the review.
//
//   node scripts/check-pull-request.mjs                    a pull request, via gh
//   node scripts/check-pull-request.mjs <pr.json>          that call, stubbed
//   node scripts/check-pull-request.mjs --run <id>         a delivery, via gh
//   node scripts/check-pull-request.mjs --run <id> --ticket <issue.json>
//                                                          that call, stubbed
//
// The two stub flags exist for the same reason the positional one does: a
// caller that already holds the payload hands it over rather than paying for a
// second `gh` call, and a test can drive both paths without a tracker.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkHeader } from "./lib/commit-message.mjs";

const SOURCE_PATHS = [
  /^apps\/[^/]+\/src\//,
  /^packages\/[^/]+\/src\//,
  /^scripts\//,
];

const CRITERIA_HEADING = /^#{2,}\s*(acceptance criteria|requirements)\s*$/i;
const HEADING = /^#{1,}\s/;
const CRITERIA_ITEM = /^\s*[-*]\s*\[[ xX]\]\s*\S/;
const DIFF_HEADER = /^diff --git a\/(.+?) b\/(.+)$/;
const RUNS = ".factory/runs";
const TICKET_FIELDS = "number,title,body,url";

const parseArguments = (argv) => {
  const flags = {};
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (!argument.startsWith("--")) {
      positional.push(argument);
      continue;
    }
    if (argument !== "--run" && argument !== "--ticket") {
      return { error: `${argument} is not an option this check takes` };
    }
    const value = argv[index + 1];
    if (value === undefined) {
      return { error: `${argument} needs a value` };
    }
    flags[argument] = value;
    index += 1;
  }
  if (flags["--run"] === undefined && flags["--ticket"] !== undefined) {
    return {
      error:
        "--ticket only means something with --run: a pull request states its own criteria",
    };
  }
  return { flags, positional };
};

const countCriteria = (body) => {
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

  return items;
};

/** The number the run's own record names as its ticket, or null for a run that
 * has none: an adopted pull request's `change.md` is markdown, and a seeded
 * change asks the tracker nothing. */
const ticketOfRun = (directory) => {
  const path = join(directory, "change.md");
  if (!existsSync(path)) return null;
  let change;
  try {
    change = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
  return Number.isInteger(change.number) ? change.number : null;
};

/** The paths the run's diff reaches, from the patch the review judged. A run
 * that has none records no change this check can read, so the caller refuses
 * rather than deciding the change touches no source. */
const changedPaths = (directory) => {
  const patch = join(directory, "diff.patch");
  if (!existsSync(patch)) return null;
  const paths = [];
  for (const line of readFileSync(patch, "utf8").split(/\r?\n/)) {
    const match = DIFF_HEADER.exec(line);
    if (match !== null) paths.push(match[2]);
  }
  return paths;
};

const readArtifact = (directory, name) => {
  const path = join(directory, name);
  return existsSync(path) ? readFileSync(path, "utf8") : null;
};

const rule = (wrong, where) =>
  `the ${where} states no acceptance criteria, and this change touches source. ${wrong}`;

const missingCriteria = {
  ticket: (number) =>
    rule(
      `Add them to the ticket's "Acceptance criteria" section as "- [ ]" task-list items: the review's Spec axis is judged against the ticket (factory.toml's commands.change), so criteria the description carries and the ticket does not are not what it reads.`,
      `ticket #${number}`,
    ),
  description: () =>
    rule(
      'Fill in the "Acceptance criteria" section of the description as "- [ ]" task-list items, the shape `.github/pull_request_template.md` shows. The review\'s Spec axis is judged against them, so a change that states none is judged against nothing.',
      "description",
    ),
};

const failuresOf = (title, touchesSource, criteria, missing) => {
  const failures = [];
  for (const problem of checkHeader(title)) {
    failures.push(`the title ${problem}`);
  }
  if (touchesSource && criteria === 0) {
    failures.push(missing);
  }
  return failures;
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

const pullRequest = (jsonPath) => {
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
  const touchesSource = files.some((file) =>
    SOURCE_PATHS.some((pattern) => pattern.test(file)),
  );

  finish(
    failuresOf(
      title,
      touchesSource,
      countCriteria(body),
      missingCriteria.description(),
    ),
    "Pull request title and description conform" +
      (touchesSource
        ? ", with acceptance criteria."
        : ". No source file changed, so no criteria are required."),
  );
};

const delivery = (id, ticketJsonPath) => {
  const directory = join(RUNS, id);
  if (!existsSync(directory)) {
    finish([`there is no run at ${directory}`], "");
  }

  const files = changedPaths(directory);
  if (files === null) {
    finish(
      [
        `${directory} records no diff.patch, so what this change touches cannot be read. That file is the review round's, and the criteria rule reads it.`,
      ],
      "",
    );
  }

  const title = (readArtifact(directory, "pr-title.txt") ?? "").trim();
  const description = readArtifact(directory, "pr-body.md") ?? "";
  const touchesSource = files.some((file) =>
    SOURCE_PATHS.some((pattern) => pattern.test(file)),
  );
  const number = ticketOfRun(directory);

  let criteria = 0;
  let missing = missingCriteria.description();
  if (number !== null) {
    let ticket;
    try {
      ticket = ticketJsonPath
        ? JSON.parse(readFileSync(ticketJsonPath, "utf8"))
        : JSON.parse(
            execFileSync(
              "gh",
              ["issue", "view", String(number), "--json", TICKET_FIELDS],
              { encoding: "utf8" },
            ),
          );
    } catch (error) {
      finish(
        [
          `the ticket #${number} could not be read: ${String(error.message).split("\n")[0]}`,
        ],
        "",
      );
    }
    criteria = countCriteria(ticket.body ?? "");
    missing = missingCriteria.ticket(number);
  } else {
    criteria = countCriteria(description);
  }

  const where =
    number === null
      ? "its description, which names no ticket"
      : `ticket #${number}`;

  finish(
    failuresOf(title, touchesSource, criteria, missing),
    touchesSource
      ? `The delivery of run ${id} conforms, with acceptance criteria in ${where}.`
      : `The delivery of run ${id} conforms. No source file changed, so no criteria are required.`,
  );
};

const { error, flags, positional } = parseArguments(process.argv.slice(2));

if (error !== undefined) {
  finish([error], "");
}

if (flags["--run"] !== undefined) {
  delivery(flags["--run"], flags["--ticket"]);
} else {
  pullRequest(positional[0]);
}
