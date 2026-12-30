#!/usr/bin/env node
// Enforces the assertion shapes CONTRIBUTING.md §8.4 names, so `pnpm lint`
// catches assertions that cannot fail before review. It decides six line-level
// shapes (self-comparing, trivial-only, assertion-free, literal expectation,
// assertion ceiling at or above the test timeout, and absence after a
// navigation) and deliberately under-fires where a line cannot read the claim.
// Rule 4 refuses the bare identifier a case body binds to a literal (ADR-0017);
// the other rules, under-fires and withdrawn shapes are ADR-0033's. Pinned by
// scripts/check-test-assertions.test.mjs.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";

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

/** An equality claim: the only matcher whose expectation a literal binding fixes. */
const EQUALITY_MATCHERS = new Set(["toBe", "toEqual", "toStrictEqual"]);
/** The literals rule 4 compares, and the only initialisers it counts. */
const LITERAL =
  /^(?:true|false|null|-?\d[\d_]*(?:\.\d+)?|"[^"\n]*"|'[^'\n]*')$/;
/** A bare identifier: the only actual rule 4 resolves against a declaration. */
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/**
 * A case opens with `it(`/`test(`, and with `it.each(…)`/`test.only(…)` forms.
 * Everything else on that namespace is not a case: a describe, a hook, a step,
 * Playwright's configuration call, or a per-file or per-case setting.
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
  "setTimeout",
  "slow",
]);
/** A case that does not run asserts nothing on purpose. */
const NOT_RUN = new Set(["todo", "skip", "fixme", "fails"]);
/** §8.4 sends a claim to a helper; a call named for asserting is that helper. */
const DELEGATED_ASSERTION = /\b(?:assert|expect)[A-Z]\w*\s*\(/;

/** The effective test timeout is Playwright's, so rule 5 reads spec files only. */
const SPEC_FILE = /\.spec\.[cm]?[jt]sx?$/;
const DEFAULT_TEST_TIMEOUT = 30_000;
const CONFIG_NAMES = ["ts", "js", "mjs", "cjs", "mts", "cts"].map(
  (extension) => `playwright.config.${extension}`,
);
/** A per-file test budget: the first source of the effective timeout. */
const TEST_SET_TIMEOUT = /\btest\s*\.\s*setTimeout\s*\(\s*(\d[\d_]*)\s*\)/g;
/** The assertion's own ceiling, as written in its option object. */
const ASSERTION_TIMEOUT = /\btimeout\s*:\s*(\d[\d_]*)\b/;
/** A navigation the case body itself issues, which rule 6 reads from. */
const NAVIGATION =
  /\b(?:page\s*\.\s*(?:goto|reload|goBack|goForward)|\b(?:gotoSettled|reloadSettled))\s*\(/g;
const NUMBER = /^\d[\d_]*$/;
const configTimeouts = new Map();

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
      start,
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

/**
 * Every equality assertion in a case body, as its own text. `.not`, `resolves`
 * and `rejects` are left out: rule 1 owns self-comparison, and a resolved value
 * is not the binding's own text.
 */
const equalityAssertionsOf = (body) => {
  const assertions = [];

  for (const match of body.matchAll(EXPECT_CALL)) {
    const open = (match.index ?? 0) + match[0].length - 1;
    const close = matchingBracket(body, open);

    if (close === -1) {
      continue;
    }

    const matcher = body.slice(close + 1).match(MATCHER);

    if (
      matcher === null ||
      matcher[1] !== undefined ||
      /resolves|rejects/.test(matcher[0]) ||
      !EQUALITY_MATCHERS.has(matcher[2])
    ) {
      continue;
    }

    const argumentOpen = close + 1 + matcher[0].length - 1;
    const argumentEnd = matchingBracket(body, argumentOpen);

    if (argumentEnd === -1) {
      continue;
    }

    assertions.push({
      index: match.index ?? 0,
      subject: normalize(body.slice(open + 1, close)),
      expected: normalize(body.slice(argumentOpen + 1, argumentEnd)),
    });
  }

  return assertions;
};

const isLiteral = (text) => LITERAL.test(text);

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether a destructuring pattern or a parameter list binds `name`. */
const bindsInPattern = (pattern, name) =>
  new RegExp(
    `(?:^|[,{\\[:])\\s*\\.{0,3}\\s*${escapeRegExp(name)}\\s*(?=[,}\\]\\s=:]|$)`,
  ).test(pattern);

/**
 * Keywords whose parenthesised expression is not a parameter list. `catch` is
 * absent on purpose: its slot binds the error, so counting it is what the
 * skip's own sentence promises.
 */
const NOT_A_PARAMETER_OWNER = new Set([
  "if",
  "for",
  "while",
  "switch",
  "return",
  "typeof",
  "new",
  "delete",
  "void",
  "throw",
  "in",
  "of",
  "do",
  "else",
  "await",
  "yield",
  "instanceof",
  "case",
  "with",
]);

/**
 * Whether the bracket at `open` opens a parameter list, read from the text
 * before it and after its close: an arrow's list, a `function`'s, or a method
 * shorthand's. A call's argument list is none of the three.
 */
const isParameterList = (before, after) => {
  if (/^\s*(?::[^=;{}]*?)?=>/.test(after)) {
    return true;
  }

  if (/\bfunction\b\s*\*?\s*[\w$]*\s*$/.test(before)) {
    return true;
  }

  const owner = before.match(
    /(?:^|[^\w$.])([A-Za-z_$][\w$]*)\s*(?:<[^<>]*>\s*)?$/,
  );

  return (
    owner !== null &&
    !NOT_A_PARAMETER_OWNER.has(owner[1]) &&
    /^\s*(?::[^{};]*)?\{/.test(after)
  );
};

/**
 * How many times the case body binds `name`: a declaration, a destructuring
 * pattern, or a parameter list. A call's argument list is not a binder, so
 * `expect(ok)` never counts.
 */
const declarationsOf = (body, name) => {
  const declared = /\b(?:const|let|var)\s+/g;
  const direct = new RegExp(`^${escapeRegExp(name)}\\b`);
  const arrowOnly = new RegExp(`\\b${escapeRegExp(name)}\\s*=>`);
  let count = arrowOnly.test(body) ? 1 : 0;

  for (const match of body.matchAll(declared)) {
    const at = (match.index ?? 0) + match[0].length;
    const head = body[at];

    if (head === "{" || head === "[") {
      const close = matchingBracket(body, at);

      if (close !== -1 && bindsInPattern(body.slice(at, close + 1), name)) {
        count += 1;
      }
    } else if (direct.test(body.slice(at))) {
      count += 1;
    }
  }

  for (
    let open = body.indexOf("(");
    open !== -1;
    open = body.indexOf("(", open + 1)
  ) {
    const close = matchingBracket(body, open);

    if (close === -1) {
      continue;
    }

    if (
      isParameterList(body.slice(0, open), body.slice(close + 1)) &&
      bindsInPattern(body.slice(open + 1, close), name)
    ) {
      count += 1;
    }
  }

  return count;
};

/**
 * Whether the body binds `name` as a `const` initialised to exactly this
 * literal, optionally behind a type annotation or a trailing `as …`.
 */
const bindsLiteral = (body, name, literal) =>
  new RegExp(
    `\\bconst\\s+${name}\\s*(?::[^;=]*)?=\\s*${escapeRegExp(literal)}\\s*(?:as\\s[^;,)\\n]+)?\\s*(?:[;,)}]|\\n|$)`,
  ).test(body);

const literalExpectations = (source) => {
  const violations = [];

  for (const testCase of casesOf(source)) {
    if (!testCase.runs) {
      continue;
    }

    for (const assertion of equalityAssertionsOf(testCase.body)) {
      const { subject, expected } = assertion;

      if (!isLiteral(expected)) {
        continue;
      }

      const literalActual = isLiteral(subject) && subject === expected;
      const fixedByBinding =
        IDENTIFIER.test(subject) &&
        !isLiteral(subject) &&
        declarationsOf(testCase.body, subject) === 1 &&
        bindsLiteral(testCase.body, subject, expected);

      if (literalActual || fixedByBinding) {
        violations.push({
          line: lineOf(source, testCase.start + assertion.index),
          rule: "literal-expectation",
        });
      }
    }
  }

  return violations;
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

/** A depth-0 property of an object literal, normalised, or null. */
const topLevelProperty = (literal, key) => {
  const segments = [];
  let depth = 0;
  let quote = null;
  let start = 0;

  for (let index = 0; index < literal.length; index += 1) {
    const char = literal[index];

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

    if (char === "," && depth === 0) {
      segments.push(literal.slice(start, index));
      start = index + 1;
    }
  }

  segments.push(literal.slice(start));

  for (const segment of segments) {
    const match = segment.match(
      /^\s*(?:"([^"]*)"|'([^']*)'|([\w$]+))\s*:\s*([\s\S]*)$/,
    );

    if (match === null) {
      continue;
    }

    if ((match[1] ?? match[2] ?? match[3]) === key) {
      return normalize(match[4]);
    }
  }

  return null;
};

/** The `timeout` a `defineConfig` object literal sets at its own top level. */
const definitionTimeout = (source) => {
  const open = source.search(/\bdefineConfig\s*\(\s*\{/);

  if (open === -1) {
    return null;
  }

  const braceAt = source.indexOf("{", open);
  const close = matchingBracket(source, braceAt);

  if (close === -1) {
    return null;
  }

  const value = topLevelProperty(source.slice(braceAt + 1, close), "timeout");

  return value !== null && NUMBER.test(value)
    ? Number(value.replace(/_/g, ""))
    : null;
};

/** The nearest config at or above `directory`, memoised, or null when none sets one. */
const configTimeoutOf = (directory) => {
  if (configTimeouts.has(directory)) {
    return configTimeouts.get(directory);
  }

  let found = false;
  let value = null;

  for (const name of CONFIG_NAMES) {
    const source = read(join(directory, name));

    if (source !== null) {
      found = true;
      value = definitionTimeout(source);
      break;
    }
  }

  const parent = dirname(directory);

  if (!found && parent !== directory) {
    value = configTimeoutOf(parent);
  }

  configTimeouts.set(directory, value);

  return value;
};

const effectiveTestTimeout = (file, source) => {
  let fromFile = null;

  for (const match of source.matchAll(TEST_SET_TIMEOUT)) {
    const budget = Number(match[1].replace(/_/g, ""));

    fromFile = fromFile === null ? budget : Math.max(fromFile, budget);
  }

  if (fromFile !== null) {
    return fromFile;
  }

  return configTimeoutOf(dirname(resolve(file))) ?? DEFAULT_TEST_TIMEOUT;
};

/**
 * Rule 5: an assertion whose ceiling cannot elapse before the test's own. The
 * effective timeout is resolved per file, because `test.setTimeout` and the
 * config are the file's, not the assertion's.
 */
const timeoutCeilings = (file, source) => {
  const effective = effectiveTestTimeout(file, source);
  const violations = [];

  for (const match of source.matchAll(EXPECT_CALL)) {
    const open = (match.index ?? 0) + match[0].length - 1;
    const close = matchingBracket(source, open);

    if (close === -1) {
      continue;
    }

    const matcher = source.slice(close + 1).match(MATCHER);

    if (matcher === null) {
      continue;
    }

    const argumentOpen = close + 1 + matcher[0].length - 1;
    const argumentEnd = matchingBracket(source, argumentOpen);

    if (argumentEnd === -1) {
      continue;
    }

    const option = source
      .slice(argumentOpen + 1, argumentEnd)
      .match(ASSERTION_TIMEOUT);

    if (option === null) {
      continue;
    }

    const ceiling = Number(option[1].replace(/_/g, ""));

    if (ceiling < effective) {
      continue;
    }

    violations.push({
      line: lineOf(source, match.index ?? 0),
      rule: "timeout-ceiling",
      detail: `the assertion's ${ceiling} ms ceiling is at or above the test's ${effective} ms timeout, so the test fails first (§8.4)`,
    });
  }

  return violations;
};

/** The case's own title, or null when the opener names none. */
const titleOf = (body) => {
  const match = body.match(/["'`]([^"'`\n]*)["'`]/);

  return match === null ? null : match[1];
};

/**
 * Rule 6: the case navigates and every claim it makes about the document after
 * that is an absence, so the loading state satisfies all of them.
 */
const absencesAfterNavigation = (source) => {
  const violations = [];

  for (const testCase of casesOf(source)) {
    if (!testCase.runs) {
      continue;
    }

    const { body } = testCase;
    let navigation = null;

    for (const match of body.matchAll(NAVIGATION)) {
      const open = (match.index ?? 0) + match[0].length - 1;
      const close = matchingBracket(body, open);

      navigation = {
        at: match.index ?? 0,
        end: close === -1 ? open + 1 : close + 1,
      };
    }

    if (navigation === null) {
      continue;
    }

    const claims = [];

    for (const match of body.matchAll(EXPECT_CALL)) {
      const at = match.index ?? 0;

      if (at < navigation.at) {
        continue;
      }

      const open = at + match[0].length - 1;
      const close = matchingBracket(body, open);

      if (close === -1) {
        continue;
      }

      const matcher = body.slice(close + 1).match(MATCHER);

      if (matcher === null) {
        continue;
      }

      const argumentOpen = close + 1 + matcher[0].length - 1;
      const argumentEnd = matchingBracket(body, argumentOpen);

      claims.push({
        argumentOpen,
        argumentEnd,
        at,
        matcher: matcher[2],
        negated: matcher[1] !== undefined,
      });
    }

    if (claims.length === 0) {
      continue;
    }

    const absences = claims.map((claim) => {
      if (claim.negated) {
        return claim.matcher === "toBeVisible";
      }

      if (claim.matcher !== "toHaveCount" || claim.argumentEnd === -1) {
        return false;
      }

      return (
        normalize(body.slice(claim.argumentOpen + 1, claim.argumentEnd)) === "0"
      );
    });

    if (!absences.every(Boolean)) {
      continue;
    }

    // An action between the navigation and the claims settles the document
    // first, so the absence is not the loading state's to satisfy.
    let settled = "";
    let cursor = navigation.end;

    for (const claim of claims) {
      const end = claim.argumentEnd === -1 ? claim.at : claim.argumentEnd;

      settled += body.slice(cursor, claim.at);
      settled += " ".repeat(end + 1 - claim.at);
      cursor = end + 1;
    }

    settled += body.slice(cursor);

    if (/[A-Za-z_$][\w$]*\s*\(/.test(settled)) {
      continue;
    }

    const [first] = claims;
    const named = `${first.negated ? "not." : ""}${first.matcher}`;
    const title = titleOf(body);

    violations.push({
      line: testCase.line,
      rule: "absence-after-navigation",
      detail: `${title === null ? "the case" : `"${title}"`} claims only ${named} about the document it navigated to, which the loading state satisfies (§8.4)`,
    });
  }

  return violations;
};

const MESSAGES = {
  "self-comparison":
    "the expectation re-uses its own subject, so it cannot fail (§8.4)",
  "trivial-only": "every assertion in this case is a shape check (§8.4)",
  "assertion-free": "the case asserts nothing (§8.4)",
  "literal-expectation":
    "the expectation is a literal its binding fixes, so it cannot fail (§8.4)",
  "timeout-ceiling":
    "the assertion's timeout is at or above the test's, so the test fails first (§8.4)",
  "absence-after-navigation":
    "the only claim about the navigated document is an absence, which the loading state satisfies (§8.4)",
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

  for (const violation of [
    ...selfComparison(text),
    ...caseViolations(text),
    ...literalExpectations(text),
    ...absencesAfterNavigation(text),
    ...(SPEC_FILE.test(file) ? timeoutCeilings(file, text) : []),
  ]) {
    violations.push({ file, ...violation });
  }
}

if (violations.length > 0) {
  for (const violation of violations.sort(
    (first, second) => first.line - second.line,
  )) {
    process.stderr.write(
      `assertions: ${toPosix(relative(process.cwd(), violation.file))}:${violation.line} ${violation.detail ?? MESSAGES[violation.rule]}\n`,
    );
  }

  process.stderr.write(`\nassertions: ${violations.length} violation(s)\n`);
  process.exit(1);
}

process.stdout.write(
  `assertions: checked ${files.length} test file(s), no violations\n`,
);
