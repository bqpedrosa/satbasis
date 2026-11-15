#!/usr/bin/env node
// Registers the pinned modern-web-guidance corpus as one pi tool, `mwg`, so a
// browser-UI stage can consult it without the standard carrying a rule no
// oracle could decide. The package declares no `main` and no `exports`, so the
// CLI is run from the path its `bin` names instead of being imported. The
// spawn is a factory argument so the test can stub it (CONTRIBUTING.md §8.5);
// the default export is what pi's loader imports.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const PACKAGE_NAME = "modern-web-guidance";
const CLI_SCRIPT_PATH = "skills/modern-web-guidance/modern-web.mjs";

const MWG_DESCRIPTION = `Consult before writing browser UI in apps/web: HTML/CSS, client-side JS, dialogs, popovers, tables, forms and validation, animation, scroll, dark mode, accessibility, Core Web Vitals. Pass query to search the guides by intent, or retrieve to fetch guide ids (comma-separated); retrieve wins when both are passed. apps/web only — never apps/api, packages/core, scripts/ or *.test.* — and adapt a guide's vanilla markup onto our base-ui primitives, never in place of them. Never reproduce its "### Modern Web Guidance" section in a reply.`;

const NO_ARGUMENT_MESSAGE =
  'mwg needs one of two arguments: query, e.g. {"query": "native dialog element"}, or retrieve, e.g. {"retrieve": "html-native-dialog, css-prefers-reduced-motion"}.';

const emptyFailureText = (status) =>
  `The modern-web-guidance CLI exited with code ${status} and printed nothing.`;

const writeTextResult = (text, isError) => ({
  content: [{ type: "text", text }],
  ...(isError ? { isError: true } : {}),
  details: {},
});

const resolveCliScript = () =>
  join(
    dirname(
      createRequire(import.meta.url).resolve(`${PACKAGE_NAME}/package.json`),
    ),
    CLI_SCRIPT_PATH,
  );

const isPresent = (value) => typeof value === "string" && value.trim() !== "";

const cliArguments = ({ query, retrieve } = {}) => {
  if (isPresent(retrieve)) {
    return ["retrieve", retrieve];
  }

  if (isPresent(query)) {
    return ["search", query];
  }

  return null;
};

const nonEmptyParts = (...parts) =>
  parts.filter((part) => typeof part === "string" && part.trim() !== "");

const createMwgTool = ({ spawn }) => ({
  name: "mwg",
  label: "Modern Web Guidance",
  description: MWG_DESCRIPTION,
  parameters: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "What to search the guides for, in the caller's words.",
      },
      retrieve: {
        type: "string",
        description: "Comma-separated guide ids to fetch in full.",
      },
    },
    additionalProperties: false,
  },
  execute: (_toolCallId, parameters) => {
    const args = cliArguments(parameters);

    if (args === null) {
      return writeTextResult(NO_ARGUMENT_MESSAGE, true);
    }

    const { error, status, stdout, stderr } = spawn(
      process.execPath,
      [resolveCliScript(), ...args],
      {
        encoding: "utf8",
        env: { ...process.env, DISABLE_TELEMETRY: "1" },
      },
    );

    if (!error && status === 0) {
      return writeTextResult(stdout);
    }

    const parts = nonEmptyParts(
      stdout,
      stderr,
      error instanceof Error ? error.message : null,
    );

    return writeTextResult(
      parts.length > 0 ? parts.join("\n") : emptyFailureText(status),
      true,
    );
  },
});

// biome-ignore lint/style/noDefaultExport: pi's extension loader imports the module's default export and refuses anything that is not a function
export default (pi) => pi.registerTool(createMwgTool({ spawn: spawnSync }));

export { createMwgTool };
