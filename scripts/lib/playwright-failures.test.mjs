import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CAUSE_LINE_BOUND, renderTranscript } from "./playwright-failures.mjs";
import { verifyVerdict } from "./verify-records.mjs";

const report = (specs) => JSON.stringify({ suites: [{ specs }] });

const spec = ({ file = "alpha.spec.ts", title, tests }) => ({
  file,
  title,
  tests,
});

const failing = (results) => ({ status: "unexpected", results });

const attempt = (overrides = {}) => ({ status: "failed", ...overrides });

const green = () => ({ status: "expected", results: [{ status: "passed" }] });

const signature = (file, title) => `FAIL apps/web/playwright/${file}::${title}`;

const MESSAGE = ["Error: boom", "- Expected 1", "+ Received 2"].join("\n");

const FRAMES = Array.from(
  { length: 20 },
  (_, index) => `    at frame${index}.ts:${index + 1}:1`,
);

const STACK = [MESSAGE, ...FRAMES].join("\n");

const ONE_CAUSE = report([
  spec({
    title: "fails",
    tests: [failing([attempt({ error: { message: MESSAGE, stack: STACK } })])],
  }),
]);

const ONE_CAUSE_TRANSCRIPT = [
  signature("alpha.spec.ts", "fails"),
  ...[
    "Error: boom",
    "- Expected 1",
    "+ Received 2",
    ...FRAMES.slice(0, CAUSE_LINE_BOUND - 3),
  ].map((line) => `  cause: ${line}`),
].join("\n");

const GATE_MESSAGE = "Error: boom-at-load-484";

const LOAD_ERROR = {
  message: GATE_MESSAGE,
  stack: [GATE_MESSAGE, "    at apps/web/playwright/broken.spec.mjs:1:7"].join(
    "\n",
  ),
  location: {
    file: "apps/web/playwright/broken.spec.mjs",
    column: 7,
    line: 1,
  },
  snippet: [
    "\u001b[90m   at \u001b[39mbroken.spec.mjs:1",
    "",
    '> 1 | throw new Error("boom-at-load-484");',
    "    |       ^",
    "  2 |",
  ].join("\n"),
};

const NO_TESTS_MESSAGE = [
  "Error: No tests found.",
  "Make sure that arguments are regular expressions matching test files.",
  'You may need to escape symbols like "$" or "*" and quote the arguments.',
].join("\n");

const NO_TESTS_ERROR = {
  message: NO_TESTS_MESSAGE,
  stack: NO_TESTS_MESSAGE,
};

const GATE_REPORT = JSON.stringify({ suites: [], errors: [LOAD_ERROR] });

const GATE_TRANSCRIPT = [
  "FAIL integration",
  `  cause: ${GATE_MESSAGE}`,
  "  cause:     at apps/web/playwright/broken.spec.mjs:1:7",
].join("\n");

describe("renderTranscript", () => {
  it("prints the signature and then the error's message and the bounded first lines of its stack", () => {
    assert.equal(renderTranscript(ONE_CAUSE, ""), ONE_CAUSE_TRANSCRIPT);
  });

  it("bounds one cause so a long stack cannot crowd out the cases after it", () => {
    const causes = renderTranscript(ONE_CAUSE, "")
      .split("\n")
      .filter((line) => line.startsWith("  cause: "));

    assert.equal(causes.length, CAUSE_LINE_BOUND);
    assert.equal(causes.at(-1), `  cause: ${FRAMES[CAUSE_LINE_BOUND - 4]}`);
  });

  it("reads error as the one cause and never prints errors[] beside it", () => {
    const both = report([
      spec({
        title: "both",
        tests: [
          failing([
            attempt({
              error: {
                message: "Error: primary",
                stack: "Error: primary\n    at a.ts:1:1",
              },
              errors: [
                {
                  message: "Error: secondary-copy",
                  location: { file: "a.ts", line: 1, column: 1 },
                },
              ],
            }),
          ]),
        ],
      }),
    ]);

    assert.equal(
      renderTranscript(both, ""),
      [
        signature("alpha.spec.ts", "both"),
        "  cause: Error: primary",
        "  cause:     at a.ts:1:1",
      ].join("\n"),
    );
    assert.equal(renderTranscript(both, "").includes("secondary-copy"), false);
  });

  it("reads errors[] when error is absent, each message with its location and no undefined", () => {
    const errorsOnly = report([
      spec({
        title: "errors",
        tests: [
          failing([
            attempt({
              status: "timedOut",
              error: null,
              errors: [
                {
                  message: "Error: no stack",
                  location: {
                    file: "apps/web/playwright/errors.spec.ts",
                    line: 5,
                    column: 3,
                  },
                },
                { message: "Error: second entry" },
              ],
            }),
          ]),
        ],
      }),
    ]);

    const transcript = renderTranscript(errorsOnly, "");

    assert.equal(
      transcript,
      [
        signature("alpha.spec.ts", "errors"),
        "  cause: Error: no stack",
        "  cause: apps/web/playwright/errors.spec.ts:5:3",
        "  cause: Error: second entry",
      ].join("\n"),
    );
    assert.equal(transcript.includes("undefined"), false);
  });

  it("prints the stderr stream once for the gate when no case names a cause", () => {
    const causeLess = report([
      spec({ title: "one", tests: [failing([attempt()])] }),
      spec({
        file: "beta.spec.ts",
        title: "two",
        tests: [failing([attempt()])],
      }),
    ]);

    const transcript = renderTranscript(
      causeLess,
      "boom in stderr\nsecond line",
    );

    assert.equal(
      transcript,
      [
        signature("alpha.spec.ts", "one"),
        signature("beta.spec.ts", "two"),
        "  cause: boom in stderr",
        "  cause: second line",
      ].join("\n"),
    );
    assert.equal(transcript.split("boom in stderr").length, 2);
  });

  it("never prints the stderr stream when a case named a cause", () => {
    assert.equal(
      renderTranscript(ONE_CAUSE, "stderr-canary"),
      ONE_CAUSE_TRANSCRIPT,
    );
    assert.equal(
      renderTranscript(ONE_CAUSE, "stderr-canary").includes("stderr-canary"),
      false,
    );
  });

  it("prints a flaky spec and the cause of its failed attempt", () => {
    const flaky = report([
      spec({
        title: "flaky",
        tests: [
          {
            status: "flaky",
            results: [
              attempt({
                error: {
                  message: "Error: flake",
                  stack: "Error: flake\n    at f.ts:1:1",
                },
              }),
              { status: "passed" },
            ],
          },
        ],
      }),
    ]);

    assert.equal(
      renderTranscript(flaky, ""),
      [
        signature("alpha.spec.ts", "flaky"),
        "  cause: Error: flake",
        "  cause:     at f.ts:1:1",
      ].join("\n"),
    );
  });

  it("walks nested suites in report order and prints one signature per spec", () => {
    const nested = JSON.stringify({
      suites: [
        {
          specs: [
            spec({
              title: "first",
              tests: [failing([attempt({ error: { message: "Error: a" } })])],
            }),
          ],
          suites: [
            {
              specs: [
                spec({
                  title: "second",
                  tests: [
                    failing([attempt({ error: { message: "Error: b" } })]),
                    failing([attempt({ error: { message: "Error: c" } })]),
                  ],
                }),
              ],
              suites: [
                {
                  specs: [
                    spec({
                      title: "third",
                      tests: [
                        failing([attempt({ error: { message: "Error: d" } })]),
                      ],
                    }),
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    const transcript = renderTranscript(nested, "");

    assert.deepEqual(
      transcript
        .split("\n")
        .filter((line) => line.startsWith("FAIL "))
        .map((line) => line.replace("FAIL ", "")),
      [
        "apps/web/playwright/alpha.spec.ts::first",
        "apps/web/playwright/alpha.spec.ts::second",
        "apps/web/playwright/alpha.spec.ts::third",
      ],
    );
    assert.equal(transcript.includes("Error: b"), true);
    assert.equal(transcript.includes("Error: c"), false);
  });

  it("strips ANSI colour, so a redirected report reads as plain text", () => {
    const colored = report([
      spec({
        title: "colored",
        tests: [
          failing([
            attempt({
              error: {
                message: "Error: \u001b[31mred\u001b[39m",
                stack: "Error: \u001b[31mred\u001b[39m\n    at c.ts:2:3",
              },
            }),
          ]),
        ],
      }),
    ]);

    const transcript = renderTranscript(colored, "");

    assert.equal(
      transcript,
      [
        signature("alpha.spec.ts", "colored"),
        "  cause: Error: red",
        "  cause:     at c.ts:2:3",
      ].join("\n"),
    );
    assert.equal(transcript.includes("\u001b"), false);
  });

  it("copies no page content: stdout, stderr, attachments and error.value stay out", () => {
    const canary = report([
      spec({
        title: "canary",
        tests: [
          failing([
            {
              status: "failed",
              stdout: [{ text: "CANARY" }],
              stderr: [{ text: "CANARY" }],
              attachments: [{ name: "error-context", body: "CANARY" }],
              errors: [],
              error: {
                message: "Error: real",
                stack: "Error: real\n    at r.ts:1:1",
                value: "CANARY",
                snippet: "CANARY",
              },
            },
          ]),
        ],
      }),
    ]);

    assert.equal(renderTranscript(canary, "").includes("CANARY"), false);
  });

  it("keeps every signature of a gate with 106 failing specs", () => {
    const many = report(
      Array.from({ length: 106 }, (_, index) =>
        spec({
          title: `case ${index}`,
          tests: [
            failing([attempt({ error: { message: `Error: ${index}` } })]),
          ],
        }),
      ),
    );

    const signatures = renderTranscript(many, "")
      .split("\n")
      .filter((line) => line.startsWith("FAIL "));

    assert.equal(signatures.length, 106);
    assert.equal(
      signatures.at(-1),
      "FAIL apps/web/playwright/alpha.spec.ts::case 105",
    );
  });

  it("leaves every cause line inert to the reader that counts verdicts", () => {
    const misleading = report([
      spec({
        title: "one",
        tests: [
          failing([
            attempt({
              error: {
                message:
                  "FAIL apps/web/playwright/fake.spec.ts::fake\nPASS lint\nError: real",
              },
            }),
          ]),
        ],
      }),
    ]);

    const verdict = verifyVerdict(renderTranscript(misleading, ""));

    assert.deepEqual(verdict.passes, []);
    assert.deepEqual(verdict.failures, [
      "apps/web/playwright/alpha.spec.ts::one",
    ]);
  });

  it("renders nothing for a report it cannot parse or one that names no failing spec", () => {
    assert.equal(renderTranscript("not a report", "boom"), "");
    assert.equal(renderTranscript(JSON.stringify({ suites: [] }), ""), "");
    assert.equal(
      renderTranscript(
        report([spec({ title: "green", tests: [green()] })]),
        "boom",
      ),
      "",
    );
  });

  it("renders FAIL integration and the report's top-level error for a report that names no failing spec", () => {
    assert.equal(renderTranscript(GATE_REPORT, ""), GATE_TRANSCRIPT);
  });

  it("counts the load-error transcript as one integration failure and no pass", () => {
    const verdict = verifyVerdict(renderTranscript(GATE_REPORT, ""));

    assert.deepEqual(verdict.failures, ["integration"]);
    assert.deepEqual(verdict.passes, []);
  });

  it("bounds the gate-level block to CAUSE_LINE_BOUND lines across every top-level error", () => {
    const stack = [
      "Error: long",
      "",
      "    at \u001b[31mframe0.ts:1:1\u001b[39m",
      ...FRAMES.slice(1),
    ].join("\n");
    const long = JSON.stringify({
      suites: [],
      errors: [{ message: "Error: long", stack }, NO_TESTS_ERROR],
    });
    const transcript = renderTranscript(long, "");
    const causes = transcript
      .split("\n")
      .filter((line) => line.startsWith("  cause: "));

    assert.equal(causes.length, CAUSE_LINE_BOUND);
    assert.equal(causes.at(-1), "  cause:     at frame10.ts:11:1");
    assert.equal(transcript.includes("\u001b"), false);
  });

  it("prints every top-level error in report order, each message before its stack", () => {
    const both = JSON.stringify({
      suites: [],
      errors: [LOAD_ERROR, NO_TESTS_ERROR],
    });

    assert.equal(
      renderTranscript(both, ""),
      [
        "FAIL integration",
        `  cause: ${GATE_MESSAGE}`,
        "  cause:     at apps/web/playwright/broken.spec.mjs:1:7",
        ...NO_TESTS_MESSAGE.split("\n").map((line) => `  cause: ${line}`),
      ].join("\n"),
    );
  });

  it("copies no top-level error's location or snippet", () => {
    const extras = JSON.stringify({
      suites: [],
      errors: [
        {
          message: "Error: with extras",
          stack: "Error: with extras\n    at c.ts:1:1",
          location: { file: "CANARY-LOCATION", line: 1, column: 1 },
          snippet: "CANARY-SNIPPET",
        },
      ],
    });
    const transcript = renderTranscript(extras, "");

    assert.equal(
      transcript,
      [
        "FAIL integration",
        "  cause: Error: with extras",
        "  cause:     at c.ts:1:1",
      ].join("\n"),
    );
    assert.equal(transcript.includes("CANARY"), false);
    assert.equal(transcript.includes("undefined"), false);
  });

  it("prints nothing for a top-level entry that carries neither message nor stack", () => {
    const bare = JSON.stringify({ suites: [], errors: [{}] });
    const transcript = renderTranscript(bare, "");

    assert.equal(transcript, "FAIL integration");
    assert.equal(transcript.includes("undefined"), false);
  });

  it("renders nothing for a report with no failing spec and no top-level error", () => {
    assert.equal(renderTranscript(JSON.stringify({ suites: [] }), "boom"), "");
    assert.equal(
      renderTranscript(JSON.stringify({ suites: [], errors: null }), ""),
      "",
    );
    assert.equal(
      renderTranscript(JSON.stringify({ suites: [], errors: [] }), ""),
      "",
    );
    assert.equal(renderTranscript("not a report", "boom"), "");
  });

  it("renders the load-error block when the report carries no suites member", () => {
    assert.equal(
      renderTranscript(JSON.stringify({ errors: [LOAD_ERROR] }), ""),
      GATE_TRANSCRIPT,
    );
  });

  it("does not append the stderr stream when the report's own error named the cause", () => {
    assert.equal(
      renderTranscript(GATE_REPORT, "stderr-canary"),
      GATE_TRANSCRIPT,
    );
  });

  it("leaves the case-level shape unchanged when top-level errors are present", () => {
    const caused = JSON.stringify({
      suites: [
        {
          specs: [
            spec({
              title: "still",
              tests: [
                failing([
                  attempt({
                    error: {
                      message: "Error: case",
                      stack: "Error: case\n    at s.ts:1:1",
                    },
                  }),
                ]),
              ],
            }),
          ],
        },
      ],
      errors: [LOAD_ERROR],
    });
    const causeLess = JSON.stringify({
      suites: [
        {
          specs: [spec({ title: "bare", tests: [failing([attempt()])] })],
        },
      ],
      errors: [LOAD_ERROR],
    });

    assert.equal(
      renderTranscript(caused, "stderr-canary"),
      [
        signature("alpha.spec.ts", "still"),
        "  cause: Error: case",
        "  cause:     at s.ts:1:1",
      ].join("\n"),
    );

    const transcript = renderTranscript(causeLess, "stderr-canary");

    assert.equal(
      transcript,
      [signature("alpha.spec.ts", "bare"), "  cause: stderr-canary"].join("\n"),
    );
    assert.equal(transcript.includes("FAIL integration"), false);
  });
});
