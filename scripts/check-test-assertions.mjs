#!/usr/bin/env node
// Enforces the assertion shapes CONTRIBUTING.md §8.4 names, so a test that
// cannot fail is caught by `pnpm lint` instead of surfacing as a review finding.
// Run 244 passed on `hard 0, judgement 4` and merged five assertions that
// proved nothing; #256 repaired the five and this is the part of that class a
// line can decide. Six rules, each a decision rather than a heuristic: nobody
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
//   4. Literal expectation. The actual is a literal its own binding fixes, or a
//      literal compared with itself, so no run can make the expectation false.
//      #232's review raised the shape as judgement finding J1:
//      `const notAnEvent: [Extract<ResolvedBasis, LedgerEvent>] extends [never]
//      ? true : never = true;` followed by `expect(notAnEvent).toBe(true)`,
//      where the conditional type carries the claim and the runtime assertion
//      carries none. #389 removed that instance; rule 4 holds the shape.
//   5. Assertion ceiling at or above the test timeout. A Playwright expectation
//      whose `timeout` option is not below the effective test timeout can never
//      elapse: the test fails as `Test timeout of 30000ms exceeded` first. 448's
//      review recorded the shape as finding C14 at
//      `apps/web/playwright/unpaired.spec.ts:60-62`, where `timeout: 30_000`
//      equals Playwright's default.
//   6. Absence claim after a navigation. The case navigates, then asserts only
//      that something is absent, and the loading state satisfies that claim:
//      440's review named it S2 at `apps/web/playwright/activity.spec.ts:414`,
//      where `activity-row` has count 0 both for an empty ledger and for a
//      document still rendering `LedgerTableSkeleton`.
//
// Rule 4's shape, written so a later change re-takes the count rather than
// trusting this prose. An assertion is a violation when the matcher is `toBe`,
// `toEqual` or `toStrictEqual` and either
//
//   * the actual is a literal the expectation names, as in `expect(true).
//     toBe(true)`, or
//   * the actual is a bare identifier the case body binds with
//     `const <id>[: <annotation>] = <the same literal text>`, optionally behind a
//     trailing `as …` (`const ok = true as boolean`). The annotation may span
//     lines but carries no `;` or `=`, which is the #232 form.
//
// A literal is `true`, `false`, `null`, a number, or a single- or double-quoted
// string. The comparison is on normalised text, so `1_000` against `1000`, and
// `"x"` against `'x'`, are different literals here: the rule under-fires rather
// than guess.
//
// Measured on `412975a` over the 158 files `TEST_FILE` selects — its pattern
// `/\.(?:test|spec)\.[cm]?[jt]sx?$/` over apps/ and packages/, 143 `*.test.*`
// and 15 `*.spec.*` — rule 4 fires zero times, and each shape the issue widened
// to counts zero on its own:
//
//   literalActual 0  `expect(true).toBe(true)`
//   constBound    0  `const ok = true; expect(ok).toBe(true)`
//   asCast        0  `const ok = true as boolean; expect(ok).toBe(true)`
//   callBound     0  `const ok = Boolean(true); expect(ok).toBe(true)`
//   propertyPath  0  `const s = { ok: true }; expect(s.ok).toBe(true)`
//
// The per-shape keys are this record's, not a flag: the check reports the one
// class as `literal-expectation`, and prints the file count it swept. The
// revision before #389, taken with `git show
// 412975a^:packages/core/src/accounting/basis.test.ts` into a scratch root and
// swept with `node scripts/check-test-assertions.mjs <root>`, fires once, at
// line 209 of that file.
//
// What rule 4 does not read, and why no line can:
//
//   * The call-bound and property-path shapes above can differ — a call returns
//     what it is written to return, an object member can be written — so they
//     stay with the review CONTRIBUTING.md §8.4 names, not with a matcher.
//   * The binding must sit in the case body. A describe- or file-scope `const`
//     asserted inside a case is not reached, because resolving it needs
//     shadowing awareness a line cannot do soundly. The file-wide sweep above
//     counted what such a rule would have seen, and found nothing.
//   * A name bound more than once in the body, under any binder, is skipped
//     rather than guessed: a declaration, a destructuring pattern, or a
//     parameter. A call's argument list is not a binder, so `expect(ok)` leaves
//     rule 4 firing, and a type annotation that mentions the name widens the
//     skip instead, because the rule under-fires rather than mis-fires.
//   * `let` and `var` are never rule 4's binding: `apps/web/playwright/
//     settings.spec.ts:178,222` (`let downloads = 0`), `use-backup-export.
//     test.tsx:33,52`, `use-backup-restore.test.tsx:40,72` and
//     `wallet-scan.test.ts:972` initialise to a literal and reassign before the
//     assertion, which a run can make false.
//   * A `const` bound to a literal is routinely the expectation's subject, not
//     its actual (`const status = "active"; expect(row.status).toBe(status)`),
//     and that assertion fails on a changed row.
//
// Rule 5's shape, written so a later change re-takes the count rather than
// trusting this prose. An assertion is a violation when the file is a `.spec.`
// file and the matcher call's argument list carries `timeout: <a numeric
// literal>` greater than or equal to the effective test timeout. The comparison
// is inclusive, because the test's own timeout elapses no later than an
// assertion waiting exactly as long: `30_000` against `30_000` is refused and
// `29_999` is accepted. The message names both numbers.
//
// The effective test timeout, in precedence order:
//
//   1. a numeric `test.setTimeout(<n>)` anywhere in the spec's file — the
//      largest, when the file names more than one, which is the direction that
//      under-fires;
//   2. else `timeout` read from the top level of the object literal passed to
//      `defineConfig` in the nearest `playwright.config.{ts,js,mjs,cjs,mts,cts}`
//      at or above the spec's directory. A value that is not a numeric literal
//      is absent rather than guessed;
//   3. else Playwright's default, `30_000`.
//
// `webServer.timeout` (`apps/web/playwright.config.ts:27`, `180_000`) and
// `expect.timeout` are nested, so neither is the test timeout. On `3e39c4a` the
// config declares no top-level `timeout`, so `unpaired.spec.ts:60-62`'s
// `30_000` equals the default and is refused.
//
// Measured on `3e39c4a` over the 174 files `TEST_FILE` selects: rule 5 fires
// once, at `unpaired.spec.ts:60`. Every other ceiling in the tree is below the
// default — `settings.spec.ts:309` (20 000), `activity.spec.ts:208` (15 000),
// `sources.spec.ts:293,302,306` (15 000) and `wallet-spend.spec.ts:15,37`
// (15 000) — and `consolidation.spec.ts:14`'s `120_000` is a
// `test.describe.configure`, not an option object. The change that added the
// rule repaired the one fire, so it fires zero times on the delivered tree.
//
// What rule 5 does not read, and why no line can:
//
//   * `.test.` files. The effective timeout is Playwright's, and a `.test.`
//     file's assertion timeout answers to Vitest's own, which this check does
//     not model. `apps/web/playwright/*.spec.ts` carries the eight `timeout:`
//     sites listed above; the eight in `apps/web/src/**/*.test.tsx` are
//     `waitFor` budgets of another scale (`{ timeout: 3000 }`) and answer to
//     Vitest.
//   * A fourth source of an effective timeout: `test.describe.configure({
//     timeout })` (`consolidation.spec.ts:14`, `120_000`), `test.slow()` and a
//     project-level `timeout`. Each is measured to have zero effect on this
//     tree; a later change that widens the rule takes that decision in its own
//     record.
//   * An assertion inside a case only. Nothing is scoped out: the ceiling's
//     relation to the test timeout does not depend on the case, and a helper's
//     assertion (`wallet-spend.spec.ts:14-16`) is inherited by every case that
//     calls it.
//
// Rule 6's shape. A case is a violation when its body navigates — `page.goto(`,
// `page.reload(`, `page.goBack(`, `page.goForward(`, `gotoSettled(` or
// `reloadSettled(` — and every assertion the case makes after the last of those
// is an absence:
//
//   * `toHaveCount(0)`, on a filtered locator or not: the filter is about which
//     rows the document holds, not about whether it finished rendering;
//   * `not.toBeVisible`.
//
// Either matcher is read through `expect` and through `expect.poll` alike,
// because both are the same assertion call once its arguments are skipped: a
// polled `not.toBeVisible` is the same claim as an awaited one, and
// `expect.poll(…).toHaveCount(0)` is the same claim as `toHaveCount(0)`.
//
// It reports the case once, at the case's own line, naming the case and the
// matcher. A case with no assertion after its last navigation is no violation:
// there is no absence claim for a loading state to satisfy, and that case's
// silence is rule 3's. Nor is a case that acts after its last navigation — a
// `click`, a `fill`, a helper's assertion: the action waits for its target to
// be actionable, so the document had booted before the claim.
//
// Measured on `3e39c4a`: rule 6 fires twice, both in
// `apps/web/playwright/activity.spec.ts` — the delete-and-remove case and "C22 —
// keeps a deleted entry deleted across a re-import of the same statement".
// Both were repaired in the change that added the rule, so it fires zero times
// on the delivered tree.
//
// What rule 6 does not read, and why the rule under-fires rather than guess
// (ADR-0017):
//
//   * A navigation issued by a click
//     (`page.getByTestId(…).click()`), or one inside a helper the case does not
//     name. `apps/web/playwright/settle.ts` is the one place a raw navigation
//     remains outside `apps/web/playwright/csp.spec.ts`, and the two calls the
//     case body issues from it — `gotoSettled(` and `reloadSettled(` — are read
//     above, so the navigation every case in this tree issues is one this rule
//     sees. Any other helper the case calls (`openLedger`, `seedLedgerRows`) is
//     unread, because the case body is the only text read. Reading the two
//     settles does not make the rule fire less: one resolves once the loaded
//     document publishes a `[data-gate-state]` that is not `starting`, not once
//     the screen's ledger query answers, so `LedgerTableSkeleton` renders
//     `activity-loading` and no row while an absence is claimed (ADR-0076).
//     `scripts/check-navigations.mjs` is the oracle for the navigation itself
//     (§8.4).
//   * What the action after a navigation was. Any call left once the assertions
//     are blanked accepts the case, so a `waitForTimeout` or a helper call
//     under-fires rather than being judged.
//   * `toBeHidden` and `not.toBeAttached` as absences. On `3e39c4a` no case's
//     only post-navigation claim is either, so the narrower set costs nothing.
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
// *An assertion made only about a local fixture* is not rule 4's shape: #256's
// two premises (`expect(claimed.pairingStatus).toBe("pending")`,
// `expect(group.outflowEventIds).toContain(outflow?.id)`) assert a property path
// and a containment, so rule 4 passes them, and the premise is load-bearing — a
// rule against the filler would kill it. What rule 4 does refuse is the bare
// identifier the case body binds to a literal, `const shortfallSats = 0;
// expect(shortfallSats).toBe(0)`, so what stays with the review is an assertion
// about a fixture's property or a value read off it. Counting a binder can only
// remove a firing, so the sweep above still stands.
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
// on click" clicked and asserted nothing (rule 3). Rules 5 and 6 found three
// between them, all repaired in the change that added them. It fires zero times
// on the tree as it stands; it is a regression guard.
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
