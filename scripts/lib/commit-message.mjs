export const ALLOWED_TYPES = [
  "feat",
  "fix",
  "chore",
  "refactor",
  "perf",
  "test",
  "docs",
];

export const DEPENDENCY_BOT = /(dependabot|renovate)/i;

const HEADER = /^([a-z]+)(?:\(([^)]+)\))?!?: (.+)$/;
const SCOPE = /^[a-z0-9._/-]+$/;
const TRAILER = /^(co-authored-by|generated-by)\s*:/i;
const FOOTER = /^[A-Za-z-]+:\s/;
const URL = /:\/\//;
const BODY_LIMIT = 72;

export const checkHeader = (header) => {
  const problems = [];
  const match = header.match(HEADER);

  if (!match) {
    problems.push("does not read as <type>[optional scope]: <description>");
    return problems;
  }

  const [, type, scope, description] = match;

  if (!ALLOWED_TYPES.includes(type)) {
    problems.push(`type ${type} is not one of ${ALLOWED_TYPES.join(", ")}`);
  }
  if (scope !== undefined && !SCOPE.test(scope)) {
    problems.push(`scope ${scope} must be lowercase, with no spaces`);
  }
  if (description.trim() === "") {
    problems.push("description is empty");
  } else {
    if (/^[A-Z]/.test(description)) {
      problems.push("description starts with a capital letter");
    }
    if (description.endsWith(".")) {
      problems.push("description ends with a period");
    }
  }

  return problems;
};

export const checkMessage = (message) => {
  const hard = [];
  const soft = [];
  const lines = message.replace(/\r\n/g, "\n").replace(/\n+$/, "").split("\n");

  hard.push(...checkHeader(lines[0] ?? ""));

  const rest = lines.slice(1);
  const body = rest[0] === "" ? rest.slice(1) : rest;

  body.forEach((line, index) => {
    const position = `line ${index + 2}`;

    if (TRAILER.test(line)) {
      hard.push(
        position +
          ": a " +
          line.split(":")[0] +
          " trailer is not added to commits, by hand or by amending",
      );
      return;
    }
    if (FOOTER.test(line) || URL.test(line) || !line.includes(" ")) {
      return;
    }
    if (line.length > BODY_LIMIT) {
      soft.push(
        position +
          " is " +
          line.length +
          " characters; CONTRIBUTING.md 2.2 wraps the body at " +
          BODY_LIMIT,
      );
    }
  });

  return { hard, soft };
};
