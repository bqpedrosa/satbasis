// Shipped by `factory init` (ADR-0327). The subject grammar is the contract
// a project's `commands.commitCheck` enforces at the implement gate, where a
// refused subject can still be reworded (ADR-0319): `<type>[optional scope]:
// <description>`, lower case, no trailing period, no generated-by trailers —
// and a body wrapped at 72 columns, which warns rather than refuses because
// the subject is what the gate can still move.
const ALLOWED_TYPES = [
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
const SIGNOFF_KEY = /^\s*Signed-off-by\s*:/i;
const SIGNOFF_REQUIRED = "Signed-off-by: Name <email>";
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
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

const isSignoff = (line) => {
  const key = SIGNOFF_KEY.exec(line);
  if (key === null) return false;
  const rest = line.slice(key[0].length).trim();
  const angled = /^(.*?)\s*<([^<>\s]+)>$/.exec(rest);
  if (angled === null) return false;
  const name = (angled[1] ?? "").trim();
  return name !== "" && EMAIL.test(angled[2] ?? "");
};

export const checkMessage = (message, options = {}) => {
  const hard = [];
  const soft = [];
  const lines = message.replace(/\r\n/g, "\n").replace(/\n+$/, "").split("\n");

  hard.push(...checkHeader(lines[0] ?? ""));

  const rest = lines.slice(1);
  const body = rest[0] === "" ? rest.slice(1) : rest;

  if (options.signoff === true) {
    const signoffs = body.filter((line) => SIGNOFF_KEY.test(line));
    if (signoffs.length === 0) {
      hard.push(`missing required trailer ${SIGNOFF_REQUIRED}`);
    } else if (signoffs.some((line) => !isSignoff(line))) {
      hard.push(
        `malformed Signed-off-by trailer: expected ${SIGNOFF_REQUIRED}`,
      );
    }
  }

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
          " characters; the commit-message contract wraps the body at " +
          BODY_LIMIT,
      );
    }
  });

  return { hard, soft };
};
