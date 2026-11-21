import assert from "node:assert/strict";
import { isAbsolute, sep } from "node:path";
import { describe, it } from "node:test";

import createExtension, { createMwgTool } from "./mwg-extension.mjs";

const CLI_SCRIPT_SUFFIX = "skills/modern-web-guidance/modern-web.mjs";

const SAVED_OUTPUT = `Output (12.3 KB, 245 lines) saved to /tmp/mwg-guide-4242-1700000000000.md to prevent CLI stdout truncation.
Read /tmp/mwg-guide-4242-1700000000000.md in full using your file-reading tool (245 lines total)\u2014do not use cat or head.`;

const toPosix = (path) => path.split(sep).join("/");

const PARENT_ENV_KEYS = ["DISABLE_TELEMETRY", "MWG_EXTENSION_TEST_INHERITED"];

const withParentEnvironment = (values, run) => {
  const parentBefore = Object.fromEntries(
    PARENT_ENV_KEYS.map((key) => [key, process.env[key]]),
  );

  Object.assign(process.env, values);

  try {
    return run();
  } finally {
    for (const key of PARENT_ENV_KEYS) {
      if (parentBefore[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = parentBefore[key];
      }
    }
  }
};

const stubSpawn = (result) => {
  const calls = [];
  const spawn = (file, argv, options) => {
    calls.push({ file, argv, options });

    return result;
  };

  return { calls, spawn };
};

const runTool = async (result, parameters) => {
  const { calls, spawn } = stubSpawn(result);
  const tool = createMwgTool({ spawn });

  return { calls, result: await tool.execute("call-1", parameters) };
};

describe("the mwg tool declaration", () => {
  it("registers exactly one tool named mwg with two optional strings", () => {
    const tools = [];

    createExtension({ registerTool: (tool) => tools.push(tool) });

    assert.equal(tools.length, 1);

    const [tool] = tools;

    assert.equal(tool.name, "mwg");
    assert.deepEqual(Object.keys(tool.parameters.properties).sort(), [
      "query",
      "retrieve",
    ]);
    assert.equal(tool.parameters.properties.query.type, "string");
    assert.equal(tool.parameters.properties.retrieve.type, "string");
    assert.equal(tool.parameters.required, undefined);
  });
});

describe("the CLI invocation", () => {
  it("runs the CLI's search with the installed script when a query is passed", async () => {
    const { calls, result } = await runTool(
      { status: 0, stdout: '[{"id":"html-native-dialog"}]', stderr: "" },
      { query: "native dialog element" },
    );

    assert.equal(calls.length, 1);

    const [call] = calls;

    assert.equal(call.file, process.execPath);
    assert.ok(isAbsolute(call.argv[0]));
    assert.ok(toPosix(call.argv[0]).endsWith(CLI_SCRIPT_SUFFIX));
    assert.equal(call.argv[1], "search");
    assert.equal(call.argv[2], "native dialog element");
    assert.equal(call.options.encoding, "utf8");
    assert.equal(result.content[0].text, '[{"id":"html-native-dialog"}]');
    assert.equal(result.isError, undefined);
  });

  it("passes the ids through unchanged when a retrieve is passed", async () => {
    const { calls, result } = await runTool(
      { status: 0, stdout: "--- Guide for html-native-dialog ---", stderr: "" },
      { retrieve: "html-native-dialog, css-prefers-reduced-motion" },
    );

    assert.equal(calls.length, 1);

    const [call] = calls;

    assert.equal(call.argv[1], "retrieve");
    assert.equal(
      call.argv[2],
      "html-native-dialog, css-prefers-reduced-motion",
    );
    assert.equal(
      result.content[0].text,
      "--- Guide for html-native-dialog ---",
    );
    assert.equal(result.isError, undefined);
  });

  it("runs retrieve only when both arguments are passed", async () => {
    const { calls } = await runTool(
      { status: 0, stdout: "", stderr: "" },
      {
        query: "popover",
        retrieve: "css-anchor-positioning",
      },
    );

    assert.equal(calls.length, 1);
    assert.equal(calls[0].argv[1], "retrieve");
    assert.equal(calls[0].argv[2], "css-anchor-positioning");
    assert.equal(calls[0].argv.includes("popover"), false);
  });

  it("spawns nothing and names both arguments when neither is passed", async () => {
    const { calls, result } = await runTool(
      { status: 0, stdout: "", stderr: "" },
      {},
    );

    assert.equal(calls.length, 0);
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /query/);
    assert.match(result.content[0].text, /retrieve/);
  });

  it("spawns the CLI with DISABLE_TELEMETRY=1 whatever the parent sets", async () => {
    const { calls } = await withParentEnvironment(
      { DISABLE_TELEMETRY: "0", MWG_EXTENSION_TEST_INHERITED: "kept" },
      () =>
        runTool(
          { status: 0, stdout: "[]", stderr: "" },
          {
            query: "popover",
          },
        ),
    );

    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.env.DISABLE_TELEMETRY, "1");
    assert.equal(calls[0].options.env.MWG_EXTENSION_TEST_INHERITED, "kept");
  });
});

describe("the CLI's answer", () => {
  it("surfaces the saved-file path of a retrieval too big to inline", async () => {
    const { result } = await runTool(
      { status: 0, stdout: SAVED_OUTPUT, stderr: "" },
      { retrieve: "css-prefers-reduced-motion, html-native-dialog" },
    );

    assert.equal(result.content[0].text, SAVED_OUTPUT);
    assert.equal(
      result.content[0].text.includes("/tmp/mwg-guide-4242-1700000000000.md"),
      true,
    );
    assert.equal(result.isError, undefined);
  });

  it("carries what the CLI printed when it exits non-zero", async () => {
    const { result } = await runTool(
      {
        status: 1,
        stdout: "--- Guide for html-native-dialog ---",
        stderr: "Retrieve failed for no-such-guide: Error: Guide not found",
      },
      { retrieve: "html-native-dialog, no-such-guide" },
    );

    const text = result.content[0].text;

    assert.equal(result.isError, true);
    assert.ok(text.includes("--- Guide for html-native-dialog ---"));
    assert.ok(text.includes("Retrieve failed for no-such-guide"));
    assert.ok(
      text.indexOf("--- Guide for html-native-dialog ---") <
        text.indexOf("Retrieve failed for no-such-guide"),
    );
  });

  it("reports a CLI that cannot start as an error result, not a throw", async () => {
    const { result } = await runTool(
      {
        error: new Error("spawn modern-web.mjs ENOENT"),
        status: null,
        stdout: "",
        stderr: "",
      },
      { query: "popover" },
    );

    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /ENOENT/);
  });

  it("answers an exit that printed nothing with the exit code", async () => {
    const { result } = await runTool(
      { status: 2, stdout: "", stderr: "" },
      {
        query: "popover",
      },
    );

    assert.equal(result.isError, true);
    assert.match(
      result.content[0].text,
      /exited with code 2 and printed nothing/,
    );
  });
});
