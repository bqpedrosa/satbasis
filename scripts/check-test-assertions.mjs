#!/usr/bin/env node
// Enforces the assertion shapes CONTRIBUTING.md §8.4 names, so a test that
// cannot fail is caught by `pnpm lint` instead of surfacing as a review finding.
// Run 244 passed on `hard 0, judgement 4` and merged five assertions that
// proved nothing; #256 repaired the five and this is the part of that class a
// line can decide. Three rules, each a decision rather than a heuristic: nobody
// can argue that any of them proves a criterion.
//
//   1. Self-comparing expectation. The expected expression is the subject, or a
//      conditional whose branch is the subject. Run 244's judgement 2:
//      `expect(event.pairingStatus).toBe(event.id.endsWith("_15") ? "pending"
//      : event.pairingStatus)`, where the expectation is read off the actual.
//   2. Trivial-only case. Every assertion in the case is a shape check —
//      toBeDefined, toBeUndefined, toBeTruthy, toBeFalsy, toBeTypeOf. Run 244's
//      judgement 4: `expect(result.current).toBeTypeOf("function")` as the
//      whole body of the only case in its file.
//   3. Assertion-free case. The case asserts nothing, which is rule 2 with the
//      last assertion removed: `app-sidebar-trigger.test.tsx` carried a case
//      that clicked a button and read the result nowhere.
//
// Two rules that were considered are absent on evidence, not on taste. They are
// recorded so the next person does not rebuild them.
//
// *Title polarity* — a title asserting the opposite of its body — is withdrawn
// before it was built. Of 1409 cases under apps/packages, 323 are titled with a
// negation ("no", "never", "cannot", "nothing", "not") and 154 of those contain
// no absence-shaped assertion at all. Read them and they are legitimate:
// "refuses an output whose value is not an integer" asserts `toBe("invalid")`;
// "reports a timeout when the upstream does not answer" asserts a status.
// English titles name scenarios; English negation is not assertion polarity. The
// rule would fire 154 times to be right about once, and that once — a case
// titled "offers no candidate of a direction the pair rule already contains"
// while asserting `toBe(true)` that such candidates exist — is what a reviewer
// reading the diff catches and a line-matcher does not. (The ticket that
// withdrew the rule counted 1418 cases and 325 negated titles; the number that
// decided it, 154, is the same under both. Prose is the oracle for prose.)
//
// *An assertion made only about a local fixture* cannot be told from a premise,
// and the premise is load-bearing: #256 added two on purpose
// (`expect(claimed.pairingStatus).toBe("pending")`,
// `expect(group.outflowEventIds).toContain(outflow?.id)`) so the negative
// assertions beside them cannot pass vacuously. A rule against the filler kills
// the premise.
//
// What is deliberately not a violation is as much a decision as what is:
//
//   * A recomputed call. `expect(f(a)).toBe(f(a))` at
//     `packages/core/src/ledger/id.test.ts:5` is a determinism claim a clock or a
//     random id can break. Rule 1 therefore reads the subject's *value*: a read
//     (an identifier, a property path, an index) is the actual's own value and
//     cannot differ, so the line is "no call in the subject".
//   * A negated self-comparison. `.not.toBe` against the subject fails every
//     run, so the suite decides it and this check has nothing to add.
//   * A subject that is part of the expectation. `expect(ids).toEqual([ids[0],
//     ids[0], ids[0]])` at `apps/api/src/lib/client-identifier.test.ts:55`
//     asserts three clients share one bucket, which a differing id fails.
//   * A delegated assertion. A case that calls something named for asserting —
//     `assertEnvelope(…)`, `expectRefusal(…)` — hands its claim to §8.4's
//     helper rule. A line-level check cannot read the helper, so the name is
//     the evidence it uses.
//
// No line-level parser can see more than the shapes above, and §4.10 leaves
// nowhere in `apps/*/src` or `packages/*/src` to suppress a finding inline, so
// every rule here is written to fire on a shape nobody can defend rather than on
// a judgement call.
//
// This check found two instances when it was written, both repaired in the
// change that added it: `apps/web/src/lib/sources-store.test.ts`'s "does nothing
// for a source that no longer exists" asserted absence twice (rule 2), and
// `apps/web/src/components/app-sidebar-trigger.test.tsx`'s "toggles the sidebar
// on click" clicked and asserted nothing (rule 3). It fires zero times on the
// tree as it stands; it is a regression guard.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

const DEFAULT_ROOTS = ["apps", "packages"];
const ROOTS = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_ROOTS;
const SOURCE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
];
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;

/** A shape check on a value in hand says what the value is, not what it means. */
const TRIVIAL_MATCHERS = new Set([
  "toBeDefined",
  "toBeUndefined",
  "toBeTruthy",
  "toBeFalsy",
  "toBeTypeOf",
]);

const EXPECT = /\bexpect\s*\(/g;
/** An assertion call: `expect(…)`, `expect.soft(…)`, `expect.poll(…)`. */
const EXPECT_CALL = /\bexpect\b\s*(?:\.\s*[A-Za-z]\w*\s*)?\(/g;
const MATCHER =
  /^\s*\.\s*(not\s*\.\s*)?(?:(?:resolves|rejects)\s*\.\s*)?(to[A-Za-z0-9_]*)\s*\(/;

/**
 * A case opens with `it(`/`test(`, and with `it.each(…)`/`test.only(…)` forms.
 * Everything else on that namespace is not a case: a describe, a hook, a step,
 * or Playwright's configuration call.
 */
const CASE_OPENER = /^[ \t]*(?:it|test)(?:\.\s*([A-Za-z]+))?\s*\(/gm;
const NOT_A_CASE = new Set([
  "describe",
  "step",
  "use",
  "configure",
  "beforeAll",
  "beforeEach",
  "afterAll",
  "afterEach",
  "extend",
]);
/** A case that does not run asserts nothing on purpose. */
const NOT_RUN = new Set(["todo", "skip", "fixme", "fails"]);
/** §8.4 sends a claim to a helper; a call named for asserting is that helper. */
const DELEGATED_ASSERTION = /\b(?:assert|expect)[A-Z]\w*\s*\(/;

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

const isDirectory = (dir) => {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
};

const walk = (dir) => {
  const files = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) {
      continue;
    }

    const full = join(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...walk(full));
    } else if (SOURCE_EXTENSIONS.includes(extname(entry.name))) {
      files.push(full);
    }
  }

  return files;
};

const toPosix = (file) => file.split(sep).join("/");

// Blanks comments while keeping every offset, so a commented-out assertion is not
// an assertion and the line numbers still point at the source they came from.
const withoutComments = (source) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "))
    .replace(
      /(^|[^:])\/\/[^\n]*/g,
      (match, prefix) => prefix + " ".repeat(match.length - prefix.length),
    );

// A trailing comma belongs to the argument list around the expression, not to
// the expression: the real shape run 244 carried ended `: event.pairingStatus,`.
const normalize = (expression) =>
  expression.replace(/\s+/g, " ").trim().replace(/,$/, "").trim();

// Index of the bracket closing the one at `start`, or -1.
const matchingBracket = (source, start) => {
  let depth = 0;
  let index = start;
  let quote = null;

  while (index < source.length) {
    const char = source[index];

    if (quote !== null) {
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === quote) {
        quote = null;
      }
      index += 1;
      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      quote = char;
    } else if (char === "{" || char === "[" || char === "(") {
      depth += 1;
    } else if (char === "}" || char === "]" || char === ")") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }

    index += 1;
  }

  return -1;
};

/** One branch of a top-level conditional, or null when the expression is not one. */
const conditionalBranches = (expression) => {
  let depth = 0;
  let quote = null;
  let question = -1;
  let nested = 0;

  for (let index = 0; index < expression.length; index += 1) {
    const char = expression[index];

    if (quote !== null) {
      if (char === "\\") {
        index += 1;
        continue;
      }
      if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }

    if ("([{".includes(char)) {
      depth += 1;
      continue;
    }

    if (")]}".includes(char)) {
      depth -= 1;
      continue;
    }

    if (depth !== 0) {
      continue;
    }

    if (
      char === "?" &&
      expression[index + 1] !== "?" &&
      expression[index + 1] !== "."
    ) {
      if (question === -1) {
        question = index;
      } else {
        nested += 1;
      }
      continue;
    }

    if (char === ":" && question !== -1) {
      if (nested === 0) {
        return [
          normalize(expression.slice(question + 1, index)),
          normalize(expression.slice(index + 1)),
        ];
      }
      nested -= 1;
    }
  }

  return null;
};

/**
 * The expectation is the actual's own value when the reasoning repeats the
 * subject without recomputing it: an identifier, a property path or an index. A
 * call is recomputed, so it can differ and rule 1 leaves it alone.
 */
const isRead = (expression) => !expression.includes("(");

const selfComparison = (source) => {
  const violations = [];

  for (const match of source.matchAll(EXPECT)) {
    const open = (match.index ?? 0) + match[0].length - 1;
    const subjectEnd = matchingBracket(source, open);

    if (subjectEnd === -1) {
      continue;
    }

    const subject = normalize(source.slice(open + 1, subjectEnd));
    const matcher = source.slice(subjectEnd + 1).match(MATCHER);

    if (matcher === null || matcher[1] !== undefined || !isRead(subject)) {
      continue;
    }

    const argumentOpen = subjectEnd + 1 + matcher[0].length - 1;
    const argumentEnd = matchingBracket(source, argumentOpen);

    if (argumentEnd === -1) {
      continue;
    }

    const expected = normalize(source.slice(argumentOpen + 1, argumentEnd));
    const branches = conditionalBranches(expected);
    const reuses =
      expected === subject ||
      branches?.some((branch) => branch === subject) === true;

    if (reuses) {
      violations.push({
        line: lineOf(source, match.index ?? 0),
        rule: "self-comparison",
      });
    }
  }

  return violations;
};

const lineOf = (source, index) => source.slice(0, index).split("\n").length;

/** The cases of one file, as the source of each case's own call. */
const casesOf = (source) => {
  const cases = [];

  for (const match of source.matchAll(CASE_OPENER)) {
    const modifier = match[1];
    const start = match.index ?? 0;

    if (modifier !== undefined && NOT_A_CASE.has(modifier)) {
      continue;
    }

    const open = start + match[0].length - 1;
    let close = matchingBracket(source, open);

    if (close === -1) {
      continue;
    }

    // `it.each(rows)(name, body)`: the call that carries the body is the second
    // one, and the rows are not a case.
    if (modifier === "each") {
      const next = source.slice(close + 1).match(/^\s*\(/);

      if (next !== null) {
        const bodyEnd = matchingBracket(source, close + 1 + next[0].length - 1);

        if (bodyEnd !== -1) {
          close = bodyEnd;
        }
      }
    }

    cases.push({
      line: lineOf(source, start),
      runs: modifier === undefined || !NOT_RUN.has(modifier),
      body: source.slice(start, close + 1),
    });
  }

  return cases;
};

/**
 * Every assertion in a case. Only the matcher on an `expect` chain counts: a
 * call named `toString` or `toRow` is a method, not a claim.
 */
const matchersOf = (body) => {
  const matchers = [];

  for (const match of body.matchAll(EXPECT_CALL)) {
    const open = (match.index ?? 0) + match[0].length - 1;
    const close = matchingBracket(body, open);

    if (close === -1) {
      continue;
    }

    const matcher = body.slice(close + 1).match(MATCHER);

    if (matcher !== null) {
      matchers.push(matcher[2]);
    }
  }

  return matchers;
};

const caseViolations = (source) => {
  const violations = [];

  for (const testCase of casesOf(source)) {
    if (!testCase.runs) {
      continue;
    }

    const matchers = matchersOf(testCase.body);

    if (matchers.length === 0) {
      if (!DELEGATED_ASSERTION.test(testCase.body)) {
        violations.push({ line: testCase.line, rule: "assertion-free" });
      }
      continue;
    }

    if (matchers.every((matcher) => TRIVIAL_MATCHERS.has(matcher))) {
      violations.push({ line: testCase.line, rule: "trivial-only" });
    }
  }

  return violations;
};

const MESSAGES = {
  "self-comparison":
    "the expectation re-uses its own subject, so it cannot fail (§8.4)",
  "trivial-only": "every assertion in this case is a shape check (§8.4)",
  "assertion-free": "the case asserts nothing (§8.4)",
};

const violations = [];
const files = ROOTS.flatMap((root) =>
  isDirectory(root) ? walk(resolve(root)) : [],
).filter((file) => TEST_FILE.test(file));

for (const file of files) {
  const source = read(file);

  if (source === null) {
    continue;
  }

  const text = withoutComments(source);

  for (const violation of [...selfComparison(text), ...caseViolations(text)]) {
    violations.push({ file, ...violation });
  }
}

if (violations.length > 0) {
  for (const violation of violations.sort(
    (first, second) => first.line - second.line,
  )) {
    process.stderr.write(
      `assertions: ${toPosix(relative(process.cwd(), violation.file))}:${violation.line} ${MESSAGES[violation.rule]}\n`,
    );
  }

  process.stderr.write(`\nassertions: ${violations.length} violation(s)\n`);
  process.exit(1);
}

process.stdout.write(
  `assertions: checked ${files.length} test file(s), no violations\n`,
);
