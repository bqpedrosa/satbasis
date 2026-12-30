#!/usr/bin/env node
// Shipped by `factory init` (ADR-0327). Validates the oracle every section of
// a standards document declares: the line that names what decides whether
// the rule is honoured. An oracle no gate runs withholds its section behind
// a marker and decides it with nothing, so the vocabulary is read exactly
// rather than searched for (ADR-0072, ADR-0090).
//
// The vocabulary is small, and this check is what makes it a fact rather than
// prose. An `Oracle:` line is valid only when it reads one of:
//
//     review      a person, or the review stage, decides it against the diff
//     —           nothing decides it but a person reading it
//     a command   a `pnpm <script>` in the root `package.json` or a
//                 `node scripts/<file>.mjs` on disk (the bare path
//                 `scripts/<file>.mjs` reads the same way), reached from
//                 the `[commands]` gates in factory.toml (`verify`, and the
//                 optional `commitCheck` and `validate`): the commands
//                 themselves, the `check <signature> <command...>` gates in
//                 a runner they name, the package scripts those commands
//                 invoke, and a `pnpm --filter <package> exec <command>`
//                 matching a workspace package's script declared through
//                 `pnpm-workspace.yaml`
//     a tool      one named in `TOOLS` below. A name there is a claim that some
//                 gate in this project runs that tool, so breaking the rule
//                 reddens something. A tool no gate runs is not an oracle.
//
// A `held by:` marker on a heading is read by the same rule, because it is the
// oracle a stage acts on: the section it marks is not handed at all, so a
// marker whose oracle is not run withholds a rule from every stage and decides
// it with nothing. That is worse than no marker.
//
// The first word is what is read, and not the whole line: a value searched
// as a substring finds `process` inside a rule id such as
// `Semgrep (example.no-raw-process-env)` and the tool it names is missed.
// The sections a marker holds need the gate, not the word.
//
// The documents are the ones `factory.toml`'s `[standards] documents` names,
// read exactly as `check-standards-window.mjs` reads them: an oracle on a
// section a stage is handed is the one that matters.
//
// The command chains are read statically: shell variables, command
// substitution and tool runners such as turbo or make are not expanded, so
// an oracle only reached through them is reported as unreachable rather than
// guessed at. Workspace packages are resolved best-effort from
// `pnpm-workspace.yaml`; a missing manifest is not a failure.
//
//   node scripts/check-standards-oracles.mjs

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseStandardsConfig } from "./check-standards-window.mjs";

const CONFIG_PATH = "factory.toml";
const PACKAGE_PATH = "package.json";
const WORKSPACE_PATH = "pnpm-workspace.yaml";

// The tool names are the shipped vocabulary, not a claim about this
// project's gates: a project that runs none of them — or others besides —
// edits this list in its own copy, because a tool no gate here runs deciding
// a rule is the silence this check exists to end (ADR-0072).
const TOOLS = new Set(["Biome", "Semgrep", "Playwright", "Vitest", "knip"]);

const HEADING = /^#{1,6}\s/;
const ORACLE = /^Oracle:\s*(.*)$/;
const MARKER = /\s*[—–-]?\s*\(?held by:\s*(.*?)\)?\s*$/i;
const REVIEW = /^review\b/;
const NOTHING = /^[—–-]+$/;
const SCRIPT_PATH = /^scripts\/[\w./-]+\.mjs$/;
const NO_SCRIPT_PATH = /^node$/;
const TRAILING = /[`.,;:)\]]+$/;
const LEADING = /^`+/;

const TABLE_HEADER = /^\[([^[\]\n]+)\]\s*$/;
const COMMAND_KEY = /^\s*(verify|commitCheck|validate)\s*=\s*(.*)$/;
const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"]);
const PACKAGE_MANAGERS = new Set(["pnpm", "npm", "yarn", "bun"]);
const SCRIPT_RUNNERS = new Set(["run-s", "run-p", "npm-run-all"]);
const NODE_EVAL_FLAGS = new Set(["-e", "--eval", "-p", "--print"]);
const NODE_VALUE_FLAGS = new Set([
  "-r",
  "--require",
  "--import",
  "--loader",
  "--experimental-loader",
  "--env-file",
  "--conditions",
  "-C",
  "--title",
]);
const SHELL_PREFIX_WORDS = new Set([
  "if",
  "then",
  "elif",
  "else",
  "fi",
  "do",
  "done",
  "while",
  "until",
  "!",
  "time",
  "command",
  "builtin",
  "exec",
  "nohup",
  "env",
]);
const MANAGER_VALUE_FLAGS = new Set([
  "-C",
  "--dir",
  "--filter",
  "-F",
  "--filter-prod",
  "--prefix",
  "--workspace",
  "--reporter",
  "--loglevel",
]);
const MANAGER_BUILTINS = new Map([
  [
    "pnpm",
    new Set([
      "add",
      "audit",
      "config",
      "create",
      "dlx",
      "env",
      "fetch",
      "i",
      "import",
      "init",
      "install",
      "licenses",
      "link",
      "list",
      "ls",
      "outdated",
      "patch",
      "prune",
      "publish",
      "rebuild",
      "remove",
      "root",
      "setup",
      "store",
      "unlink",
      "up",
      "update",
      "upgrade",
      "why",
    ]),
  ],
  [
    "npm",
    new Set([
      "access",
      "adduser",
      "audit",
      "bugs",
      "cache",
      "ci",
      "completion",
      "config",
      "dedupe",
      "deprecate",
      "diff",
      "dist-tag",
      "docs",
      "doctor",
      "edit",
      "explain",
      "explore",
      "fund",
      "help",
      "hook",
      "init",
      "install",
      "install-ci-test",
      "install-test",
      "link",
      "login",
      "logout",
      "ls",
      "list",
      "org",
      "outdated",
      "owner",
      "pack",
      "ping",
      "pkg",
      "prefix",
      "profile",
      "prune",
      "publish",
      "query",
      "rebuild",
      "repo",
      "restart",
      "root",
      "search",
      "shrinkwrap",
      "star",
      "stars",
      "team",
      "token",
      "uninstall",
      "unpublish",
      "update",
      "version",
      "view",
      "whoami",
    ]),
  ],
  [
    "yarn",
    new Set([
      "add",
      "audit",
      "autoclean",
      "bin",
      "cache",
      "check",
      "config",
      "create",
      "dlx",
      "global",
      "info",
      "init",
      "install",
      "licenses",
      "link",
      "node",
      "pack",
      "patch",
      "plugin",
      "policies",
      "publish",
      "remove",
      "set",
      "stage",
      "unlink",
      "unplug",
      "up",
      "upgrade",
      "why",
      "workspace",
      "workspaces",
    ]),
  ],
  [
    "bun",
    new Set([
      "add",
      "audit",
      "build",
      "create",
      "i",
      "info",
      "install",
      "link",
      "outdated",
      "patch",
      "pm",
      "publish",
      "remove",
      "repl",
      "test",
      "unlink",
      "update",
      "upgrade",
      "x",
    ]),
  ],
]);

const REMEDY = `name \`review\`, \`—\`, a \`pnpm <script>\` or \`node scripts/<file>.mjs\` on disk and reachable from \`[commands] verify\`, or one of ${[...TOOLS.keys()].join(", ")}`;

/** A word as the value spells it: a markdown backtick is punctuation, and so is
 * the full stop that ends the sentence the oracle was written in. */
const word = (text) => text.replace(LEADING, "").replace(TRAILING, "");

const stripTomlComment = (line) => {
  let quote = null;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];

    if (quote !== null) {
      if (quote === '"' && char === "\\") {
        index += 1;
      } else if (char === quote) {
        quote = null;
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "#") {
      return line.slice(0, index);
    }
  }

  return line;
};

const tableBody = (source, name) => {
  const lines = source.split(/\r?\n/).map(stripTomlComment);
  const start = lines.findIndex((line) => {
    const header = TABLE_HEADER.exec(line.trim());

    return header !== null && header[1].trim() === name;
  });

  if (start === -1) {
    return null;
  }

  const body = [];

  for (const line of lines.slice(start + 1)) {
    if (TABLE_HEADER.test(line.trim())) {
      break;
    }

    body.push(line);
  }

  return body.join("\n");
};

const decodeBasicString = (text) => {
  let value = "";

  for (let index = 1; index < text.length; index += 1) {
    const char = text[index];

    if (char === '"') {
      return text.slice(index + 1).trim() === "" ? value : null;
    }

    if (char !== "\\") {
      value += char;
      continue;
    }

    index += 1;

    if (index >= text.length) {
      return null;
    }

    const escaped = text[index];

    if (escaped === '"' || escaped === "\\") {
      value += escaped;
    } else if (escaped === "b") {
      value += "\b";
    } else if (escaped === "t") {
      value += "\t";
    } else if (escaped === "n") {
      value += "\n";
    } else if (escaped === "f") {
      value += "\f";
    } else if (escaped === "r") {
      value += "\r";
    } else if (escaped === "u" || escaped === "U") {
      const digits = escaped === "u" ? 4 : 8;
      const hex = text.slice(index + 1, index + 1 + digits);

      if (!new RegExp(`^[0-9A-Fa-f]{${digits}}$`).test(hex)) {
        return null;
      }

      value += String.fromCodePoint(Number.parseInt(hex, 16));
      index += digits;
    } else {
      return null;
    }
  }

  return null;
};

const parseTomlString = (raw) => {
  const text = raw.trim();

  if (text.startsWith('"""') || text.startsWith("'''")) {
    return null;
  }

  if (text.startsWith('"')) {
    return decodeBasicString(text);
  }

  if (text.startsWith("'")) {
    const end = text.indexOf("'", 1);

    return end === -1 || text.slice(end + 1).trim() !== ""
      ? null
      : text.slice(1, end);
  }

  return null;
};

/** The commands that decide a change are the chain an oracle must be reachable
 * from (ADR-0072): a script merely present in package.json is not a gate the
 * run ever reaches. */
const parseCommandsConfig = (source) => {
  const table = tableBody(source, "commands");

  if (table === null) {
    return {
      error: `${CONFIG_PATH} has no [commands] table, so no verify chain can show an oracle reachable`,
    };
  }

  const values = new Map();

  for (const line of table.split(/\r?\n/)) {
    const match = COMMAND_KEY.exec(line);

    if (match === null) {
      continue;
    }

    const key = match[1];

    if (values.has(key)) {
      return {
        error: `${CONFIG_PATH}'s [commands] ${key} is not a single readable value`,
      };
    }

    const value = parseTomlString(match[2]);

    if (value === null) {
      return {
        error: `${CONFIG_PATH}'s [commands] ${key} is not a string this check can read`,
      };
    }

    values.set(key, value);
  }

  const verify = values.get("verify");

  if (verify === undefined) {
    return {
      error: `${CONFIG_PATH} has no [commands] verify, so no verify chain can show an oracle reachable`,
    };
  }

  if (verify.trim() === "") {
    return {
      error: `${CONFIG_PATH}'s [commands] verify is empty, so no verify chain can show an oracle reachable`,
    };
  }

  for (const key of ["commitCheck", "validate"]) {
    const value = values.get(key);

    if (value !== undefined && value.trim() === "") {
      return {
        error: `${CONFIG_PATH}'s [commands] ${key} is empty, so no chain can show an oracle reachable`,
      };
    }
  }

  return {
    verify,
    commitCheck: values.get("commitCheck"),
    validate: values.get("validate"),
  };
};

const normalizePath = (token) => {
  let path = token.replace(/^\{root\}\//, "").replace(/\\/g, "/");

  while (path.startsWith("./")) {
    path = path.slice(2);
  }

  const normalized = posix.normalize(path);

  return normalized.startsWith("./") ? normalized.slice(2) : normalized;
};

const unquoteYaml = (text) => {
  const value = text.trim();

  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1);
  }

  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }

  return value;
};

const splitYamlFlow = (text) => {
  const parts = [];
  let current = "";
  let quote = null;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (quote !== null) {
      current += char;

      if (char === quote) {
        quote = null;
      }

      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }

    if (char === ",") {
      parts.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  parts.push(current);

  return parts;
};

const parseWorkspacePatterns = (source) => {
  const lines = source.split(/\r?\n/).map(stripTomlComment);
  const patterns = [];
  let index = 0;

  while (index < lines.length) {
    const match = /^\s*packages\s*:\s*(.*)$/.exec(lines[index]);

    if (match === null) {
      index += 1;
      continue;
    }

    const inline = match[1].trim();

    if (inline !== "") {
      if (inline.startsWith("[")) {
        let text = inline;

        while (!text.includes("]") && index + 1 < lines.length) {
          index += 1;
          text += ` ${lines[index].trim()}`;
        }

        const start = text.indexOf("[");
        const end = text.lastIndexOf("]");

        if (end > start) {
          for (const part of splitYamlFlow(text.slice(start + 1, end))) {
            const value = unquoteYaml(part);

            if (value !== "") {
              patterns.push(value);
            }
          }
        }
      } else {
        const value = unquoteYaml(inline);

        if (value !== "") {
          patterns.push(value);
        }
      }

      index += 1;
      continue;
    }

    index += 1;

    while (index < lines.length) {
      const trimmed = lines[index].trim();

      if (trimmed === "") {
        index += 1;
        continue;
      }

      if (!trimmed.startsWith("-")) {
        break;
      }

      const value = unquoteYaml(trimmed.replace(/^-\s*/, ""));

      if (value !== "") {
        patterns.push(value);
      }

      index += 1;
    }
  }

  return patterns;
};

const expandWorkspacePattern = (pattern) => {
  const normalized = normalizePath(pattern).replace(/\/+$/, "");

  if (!normalized.includes("*")) {
    return [normalized];
  }

  const segments = normalized.split("/");
  const starred = segments
    .map((segment, position) => (segment.includes("*") ? position : -1))
    .filter((position) => position >= 0);

  if (starred.length !== 1) {
    return [];
  }

  const star = starred[0];
  const base = segments.slice(0, star).join("/") || ".";
  let entries;

  try {
    entries = readdirSync(base, { withFileTypes: true });
  } catch {
    return [];
  }

  const patternSource = normalized
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("[^/]+");
  const matcher = new RegExp(`^${patternSource}$`);
  const dirs = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    const candidate = [
      ...segments.slice(0, star),
      entry.name,
      ...segments.slice(star + 1),
    ].join("/");

    if (matcher.test(candidate)) {
      dirs.push(candidate);
    }
  }

  return dirs;
};

const readWorkspacePackages = () => {
  const byName = new Map();
  const byDir = new Map();
  let source;

  try {
    source = readFileSync(WORKSPACE_PATH, "utf8");
  } catch {
    return { byName, byDir };
  }

  for (const rawPattern of parseWorkspacePatterns(source)) {
    if (rawPattern.startsWith("!")) {
      continue;
    }

    for (const dir of expandWorkspacePattern(rawPattern)) {
      let manifest;

      try {
        manifest = JSON.parse(readFileSync(`${dir}/package.json`, "utf8"));
      } catch {
        continue;
      }

      if (manifest === null || typeof manifest !== "object") {
        continue;
      }

      const name =
        typeof manifest.name === "string" && manifest.name !== ""
          ? manifest.name
          : null;
      const declared =
        manifest.scripts !== null && typeof manifest.scripts === "object"
          ? manifest.scripts
          : {};
      const scripts = new Map(
        Object.entries(declared).map(([script, command]) => [
          script,
          typeof command === "string" ? command : "",
        ]),
      );

      if (name === null) {
        continue;
      }

      byName.set(name, scripts);
      byDir.set(normalizePath(dir), name);
    }
  }

  return { byName, byDir };
};

const looksLikeNodeFile = (token) =>
  !/[*?]/.test(token) && /\.(?:mjs|cjs|js|ts)$/.test(normalizePath(token));

const shellSegments = (source) => {
  const segments = [];
  let tokens = [];
  let token = "";
  let started = false;
  let quote = null;

  const pushToken = () => {
    if (started) {
      tokens.push(token);
      token = "";
      started = false;
    }
  };

  const pushSegment = () => {
    pushToken();

    if (tokens.length > 0) {
      segments.push(tokens);
      tokens = [];
    }
  };

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];

    if (quote === "'") {
      started = true;

      if (char === "'") {
        quote = null;
      } else {
        token += char;
      }

      continue;
    }

    if (quote === '"') {
      started = true;

      if (char === "\\") {
        const next = source[index + 1];

        if (next === '"' || next === "\\" || next === "$" || next === "`") {
          token += next;
          index += 1;
        } else if (next !== "\n") {
          token += char;
        } else {
          index += 1;
        }
      } else if (char === '"') {
        quote = null;
      } else {
        token += char;
      }

      continue;
    }

    if (char === "'" || char === '"') {
      quote = char;
      started = true;
      continue;
    }

    if (char === "\\") {
      const next = source[index + 1];

      if (next === "\n") {
        index += 1;
      } else if (next !== undefined) {
        token += next;
        started = true;
        index += 1;
      } else {
        token += char;
        started = true;
      }

      continue;
    }

    if (char === "#" && !started) {
      while (index < source.length && source[index] !== "\n") {
        index += 1;
      }

      pushSegment();
      continue;
    }

    if (char === " " || char === "\t" || char === "\r") {
      pushToken();
      continue;
    }

    if (char === "\n" || char === ";") {
      pushSegment();
      continue;
    }

    if (char === "&") {
      if (source[index + 1] === "&") {
        index += 1;
      }

      pushSegment();
      continue;
    }

    if (char === "|") {
      if (source[index + 1] === "|") {
        index += 1;
      }

      pushSegment();
      continue;
    }

    token += char;
    started = true;
  }

  pushSegment();

  return segments;
};

/** What the `[commands]` gates reach when followed through their runner gates
 * and package scripts. Everything else is an oracle no run executes. */
const resolveVerifyChain = (
  gates,
  { scripts, read, workspace, workspaceByDir },
) => {
  const reachedScripts = new Set();
  const reachedFiles = new Set();
  const visitedScripts = new Set();
  const visitedFiles = new Set();
  let unresolved = null;

  const fail = (message) => {
    if (unresolved === null) {
      unresolved = message;
    }
  };

  const processCommandString = (command, via) => {
    for (const tokens of shellSegments(command)) {
      handleTokens(tokens, via);
    }
  };

  const processShellText = (text, via) => {
    const lines = [];
    let pending = "";

    for (const raw of text.split(/\r?\n/)) {
      if (/\\\s*$/.test(raw)) {
        pending += raw.replace(/\\\s*$/, " ");
        continue;
      }

      lines.push(pending + raw);
      pending = "";
    }

    if (pending !== "") {
      lines.push(pending);
    }

    for (const line of lines) {
      const trimmed = line.trim();

      if (trimmed === "" || trimmed.startsWith("#")) {
        continue;
      }

      processCommandString(line, via);
    }
  };

  const markFile = (rawToken) => {
    const path = normalizePath(rawToken);

    if (path === "" || path.startsWith("-")) {
      return;
    }

    reachedFiles.add(path);
  };

  const followShellFile = (rawToken, via) => {
    const path = normalizePath(rawToken);

    if (path === "" || path.startsWith("-")) {
      return;
    }

    reachedFiles.add(path);

    if (visitedFiles.has(path)) {
      return;
    }

    visitedFiles.add(path);

    const content = read(path);

    if (content === null) {
      fail(`${via} runs \`${rawToken}\`, which cannot be read`);
      return;
    }

    processShellText(content, `shell script \`${path}\``);
  };

  const followScript = (name, via) => {
    if (!scripts.has(name)) {
      fail(
        `${via} runs \`${name}\`, but ${PACKAGE_PATH} declares no \`${name}\` script`,
      );
      return;
    }

    reachedScripts.add(name);

    if (visitedScripts.has(name)) {
      return;
    }

    visitedScripts.add(name);
    processCommandString(
      scripts.get(name) ?? "",
      `${PACKAGE_PATH} script \`${name}\``,
    );
  };

  const visitedWorkspaceScripts = new Set();

  const followWorkspaceScript = (packageName, scriptName, command, via) => {
    reachedScripts.add(scriptName);

    const key = `${packageName}\0${scriptName}`;

    if (visitedWorkspaceScripts.has(key)) {
      return;
    }

    visitedWorkspaceScripts.add(key);
    processCommandString(
      command,
      `${via} workspace package \`${packageName}\` script \`${scriptName}\``,
    );
  };

  const cleanSelector = (raw) => {
    let selector = raw.trim();

    while (selector.length > 0) {
      let next = selector;

      if (next.startsWith("...")) {
        next = next.slice(3);
      }

      if (next.startsWith("^")) {
        next = next.slice(1);
      }

      if (next.endsWith("...")) {
        next = next.slice(0, -3);
      }

      if (next.endsWith("^")) {
        next = next.slice(0, -1);
      }

      if (next === selector) {
        break;
      }

      selector = next;
    }

    if (selector.startsWith("{") && selector.endsWith("}")) {
      selector = selector.slice(1, -1);
    }

    return selector;
  };

  const selectWorkspacePackages = (filters) => {
    const selected = [];
    const seen = new Set();

    for (const raw of filters) {
      if (raw.trim().startsWith("!")) {
        continue;
      }

      const selector = cleanSelector(raw);

      if (selector === "") {
        continue;
      }

      let name = workspace?.has(selector) ? selector : null;

      if (name === null) {
        const path = normalizePath(selector.replace(/\/+$/, ""));

        name = workspaceByDir?.get(path) ?? null;
      }

      if (name === null || seen.has(name) || !workspace?.has(name)) {
        continue;
      }

      seen.add(name);
      selected.push({ name, scripts: workspace.get(name) });
    }

    return selected;
  };

  const scriptCommandMatchesExec = (command, execTokens) => {
    if (execTokens.length === 0) {
      return false;
    }

    for (const segment of shellSegments(command)) {
      if (segment.length === 0 || segment.length > execTokens.length) {
        continue;
      }

      if (segment.every((token, position) => token === execTokens[position])) {
        return true;
      }
    }

    return false;
  };

  const handleNode = (tokens, start) => {
    let index = start + 1;

    while (index < tokens.length) {
      const token = tokens[index];

      if (token === "--") {
        index += 1;
        break;
      }

      if (token === "--test") {
        index += 1;
        continue;
      }

      if (NODE_EVAL_FLAGS.has(token)) {
        return;
      }

      if (NODE_VALUE_FLAGS.has(token)) {
        index += 2;
        continue;
      }

      if (token.startsWith("-")) {
        index += 1;
        continue;
      }

      if (looksLikeNodeFile(token)) {
        markFile(token);
      }

      return;
    }
  };

  const handleShell = (tokens, start, via) => {
    let index = start + 1;

    while (index < tokens.length) {
      const token = tokens[index];

      if (token === "--") {
        index += 1;
        break;
      }

      if (token.startsWith("-") && token !== "-") {
        const letters = token.replace(/^[-+]+/, "");

        if (letters.includes("c")) {
          const command = tokens[index + 1];

          if (command === undefined) {
            fail(
              `${via} runs \`${tokens[start]} ${token}\` with no command to read`,
            );
          } else {
            processCommandString(command, `${via} shell -c`);
          }

          return;
        }

        if (
          token === "-o" ||
          token === "+o" ||
          token === "-O" ||
          token === "+O"
        ) {
          index += 2;
          continue;
        }

        index += 1;
        continue;
      }

      followShellFile(token, via);
      return;
    }
  };

  const handleExecCommand = (tokens, via) => {
    if (tokens.length === 0) {
      return;
    }

    const [first] = tokens;

    if (
      SHELLS.has(first) ||
      PACKAGE_MANAGERS.has(first) ||
      SCRIPT_RUNNERS.has(first) ||
      first === "node" ||
      first === "nodejs" ||
      first === "check" ||
      SCRIPT_PATH.test(normalizePath(first))
    ) {
      handleTokens(tokens, via);
      return;
    }

    if (scripts.has(first)) {
      followScript(first, via);
    }
  };

  const handlePackageManager = (tokens, manager, via) => {
    let index = 1;
    let mode = "script";
    let explicit = false;
    const filters = [];

    const skipOptions = () => {
      while (index < tokens.length) {
        const token = tokens[index];

        if (token === "--") {
          index += 1;
          return;
        }

        if (!token.startsWith("-")) {
          return;
        }

        if (token === "--filter" || token === "-F") {
          const selector = tokens[index + 1];

          if (selector !== undefined) {
            filters.push(selector);
          }

          index += 2;
          continue;
        }

        if (token.startsWith("--filter=") || token.startsWith("-F=")) {
          filters.push(token.slice(token.indexOf("=") + 1));
          index += 1;
          continue;
        }

        if (MANAGER_VALUE_FLAGS.has(token)) {
          index += 2;
          continue;
        }

        index += 1;
      }
    };

    skipOptions();

    const action = tokens[index];

    if (action === "run" || action === "run-script" || action === "rum") {
      mode = "run";
      explicit = true;
      index += 1;
      skipOptions();
    } else if (action === "exec" || action === "x") {
      mode = "exec";
      index += 1;
      skipOptions();
    }

    if (mode === "exec") {
      const execTokens = tokens.slice(index);

      if (filters.length > 0 && execTokens.length > 0) {
        for (const { scripts: packageScripts } of selectWorkspacePackages(
          filters,
        )) {
          for (const [scriptName, command] of packageScripts) {
            if (scriptCommandMatchesExec(command, execTokens)) {
              reachedScripts.add(scriptName);
            }
          }
        }
      }

      handleExecCommand(execTokens, via);
      return;
    }

    if (index >= tokens.length) {
      return;
    }

    const target = tokens[index];

    if (target.startsWith("-")) {
      return;
    }

    let workspaceMatched = false;

    if (filters.length > 0) {
      for (const { name, scripts: packageScripts } of selectWorkspacePackages(
        filters,
      )) {
        if (packageScripts.has(target)) {
          workspaceMatched = true;
          followWorkspaceScript(
            name,
            target,
            packageScripts.get(target) ?? "",
            via,
          );
        }
      }
    }

    if (scripts.has(target)) {
      followScript(target, via);
      return;
    }

    if (workspaceMatched) {
      return;
    }

    if (
      mode === "script" &&
      !explicit &&
      MANAGER_BUILTINS.get(manager)?.has(target) === true
    ) {
      return;
    }

    fail(
      `${via} runs \`${manager}${mode === "run" ? " run" : ""} ${target}\`, but ${PACKAGE_PATH} declares no \`${target}\` script`,
    );
  };

  const handleScriptRunner = (tokens, runner, via) => {
    for (const raw of tokens.slice(1)) {
      if (raw.startsWith("-") || raw === "--") {
        continue;
      }

      if (raw.includes("*")) {
        const pattern = new RegExp(
          `^${raw
            .split("*")
            .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
            .join(".*")}$`,
        );
        const matches = [...scripts.keys()].filter((name) =>
          pattern.test(name),
        );

        if (matches.length === 0) {
          fail(
            `${via} runs \`${runner} ${raw}\`, which matches no script in ${PACKAGE_PATH}`,
          );
        }

        for (const name of matches) {
          followScript(name, via);
        }

        continue;
      }

      followScript(raw, via);
    }
  };

  const handleTokens = (tokens, via) => {
    let index = 0;

    while (index < tokens.length) {
      const token = tokens[index];

      if (ENV_ASSIGNMENT.test(token) || SHELL_PREFIX_WORDS.has(token)) {
        index += 1;
        continue;
      }

      break;
    }

    if (index >= tokens.length) {
      return;
    }

    const command = tokens[index];
    const rest = tokens.slice(index);

    if (command === "check" && rest.length >= 3) {
      handleTokens(rest.slice(2), via);
      return;
    }

    if (SHELLS.has(command)) {
      handleShell(rest, 0, via);
      return;
    }

    if (command === "node" || command === "nodejs") {
      handleNode(rest, 0);
      return;
    }

    if (PACKAGE_MANAGERS.has(command)) {
      handlePackageManager(rest, command, via);
      return;
    }

    if (SCRIPT_RUNNERS.has(command)) {
      handleScriptRunner(rest, command, via);
      return;
    }

    const path = normalizePath(command);

    if (SCRIPT_PATH.test(path)) {
      markFile(command);
      return;
    }

    if (/^scripts\/[\w./-]+\.sh$/.test(path)) {
      followShellFile(command, via);
    }
  };

  for (const gate of gates) {
    const rootSegments = shellSegments(gate.command);

    if (rootSegments.length === 0) {
      return {
        error: `${CONFIG_PATH}'s [commands] ${gate.name} names no command to read`,
      };
    }

    for (const tokens of rootSegments) {
      handleTokens(tokens, `[commands] ${gate.name}`);
    }
  }

  if (unresolved !== null) {
    return { error: unresolved };
  }

  return { reachedScripts, reachedFiles };
};

const classifyOracle = (value, context) => {
  const [first = "", second = ""] = value.trim().split(/\s+/).map(word);

  if (REVIEW.test(first) || NOTHING.test(first) || TOOLS.has(first)) {
    return { known: true };
  }

  if (NO_SCRIPT_PATH.test(first)) {
    if (!SCRIPT_PATH.test(second)) {
      return { known: false, reason: "unknown" };
    }

    if (!context.exists(second)) {
      return { known: false, reason: "unknown" };
    }

    if (!(context.reachedFiles?.has(normalizePath(second)) ?? false)) {
      return { known: false, reason: "unreachable", target: `node ${second}` };
    }

    return { known: true };
  }

  if (first === "pnpm") {
    if (!context.scripts.has(second)) {
      return { known: false, reason: "unknown" };
    }

    if (!(context.reachedScripts?.has(second) ?? false)) {
      return { known: false, reason: "unreachable", target: `pnpm ${second}` };
    }

    return { known: true };
  }

  if (SCRIPT_PATH.test(first)) {
    if (!context.exists(first)) {
      return { known: false, reason: "unknown" };
    }

    if (!(context.reachedFiles?.has(normalizePath(first)) ?? false)) {
      return { known: false, reason: "unreachable", target: first };
    }

    return { known: true };
  }

  return { known: false, reason: "unknown" };
};

/** Whether a value names something that decides the rule. A pnpm or node
 * oracle also has to be on disk and reached by the verify chain: an oracle
 * nothing runs reads exactly like one that passes (ADR-0072). */
export const oracleIsKnown = (value, context) =>
  classifyOracle(value, context).known;

/** The heading without its hashes and without the marker: what the section is
 * called when a failure has to name it. */
const headingTitle = (line) => {
  const marker = MARKER.exec(line);
  const text = marker === null ? line : line.slice(0, marker.index);

  return text.replace(/^#{1,6}\s*/, "").trim();
};

const oracleFinding = (document, section, position, value, verdict) => {
  if (verdict.reason === "unreachable") {
    return `${document}, section "${section}", ${position} \`${value}\`, which names \`${verdict.target}\` but no gate reachable from the verify chain runs it`;
  }

  return `${document}, section "${section}", ${position} \`${value}\`, which names no gate and no reviewer: ${REMEDY}`;
};

/** Every oracle one document declares, and every one of them the vocabulary does
 * not know. The section named is the heading above the line, or the document's
 * opening when a value sits before the first heading. */
export const scanDocument = (document, source, context) => {
  const findings = [];
  let section = "the lines before its first heading";
  let oracles = 0;
  let markers = 0;

  for (const line of source.split(/\r?\n/)) {
    if (HEADING.test(line)) {
      section = headingTitle(line);

      const marker = MARKER.exec(line);

      if (marker !== null) {
        markers += 1;

        const value = marker[1].trim();
        const verdict = classifyOracle(value, context);

        if (!verdict.known) {
          findings.push(
            oracleFinding(
              document,
              section,
              "marks its heading",
              `held by: ${value}`,
              verdict,
            ),
          );
        }
      }

      continue;
    }

    const oracle = ORACLE.exec(line);

    if (oracle === null) {
      continue;
    }

    oracles += 1;

    const value = oracle[1].trim();
    const verdict = classifyOracle(value, context);

    if (!verdict.known) {
      findings.push(
        oracleFinding(
          document,
          section,
          "declares",
          `Oracle: ${value}`,
          verdict,
        ),
      );
    }
  }

  return { oracles, markers, findings };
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

const main = () => {
  let source;

  try {
    source = readFileSync(CONFIG_PATH, "utf8");
  } catch {
    finish(
      [
        `cannot read ${CONFIG_PATH}, which is where [standards] names its documents`,
      ],
      "",
    );
  }

  const { error, documents } = parseStandardsConfig(source);

  if (error !== undefined) {
    finish([error], "");
  }

  const commands = parseCommandsConfig(source);
  const failures = [];

  if (commands.error !== undefined) {
    failures.push(commands.error);
  }

  let manifest;

  try {
    manifest = JSON.parse(readFileSync(PACKAGE_PATH, "utf8"));
  } catch {
    const packageError = `cannot read ${PACKAGE_PATH}, which is where a \`pnpm <script>\` oracle is looked up`;

    finish(
      failures.length > 0 ? [...failures, packageError] : [packageError],
      "",
    );
  }

  const declared =
    manifest.scripts !== null && typeof manifest.scripts === "object"
      ? manifest.scripts
      : {};
  const scripts = new Map(
    Object.entries(declared).map(([name, command]) => [
      name,
      typeof command === "string" ? command : "",
    ]),
  );
  let reachedScripts = new Set();
  let reachedFiles = new Set();

  if (commands.error === undefined) {
    const workspace = readWorkspacePackages();
    const gates = [
      { name: "verify", command: commands.verify },
      ...(commands.commitCheck === undefined
        ? []
        : [{ name: "commitCheck", command: commands.commitCheck }]),
      ...(commands.validate === undefined
        ? []
        : [{ name: "validate", command: commands.validate }]),
    ];
    const chain = resolveVerifyChain(gates, {
      scripts,
      workspace: workspace.byName,
      workspaceByDir: workspace.byDir,
      read: (path) => {
        try {
          return readFileSync(path, "utf8");
        } catch {
          return null;
        }
      },
    });

    if (chain.error !== undefined) {
      failures.push(chain.error);
    } else {
      reachedScripts = chain.reachedScripts;
      reachedFiles = chain.reachedFiles;
    }
  }

  const context = {
    scripts: new Set(scripts.keys()),
    exists: existsSync,
    reachedScripts,
    reachedFiles,
  };
  const findings = [];
  const summaries = [];

  for (const document of documents) {
    let content;

    try {
      content = readFileSync(document, "utf8");
    } catch {
      finish(
        [`${document} is named by [standards] documents and cannot be read`],
        "",
      );
    }

    const {
      oracles,
      markers,
      findings: documentFindings,
    } = scanDocument(document, content, context);

    findings.push(...documentFindings);
    summaries.push(
      `${document} names ${oracles} Oracle line(s) and ${markers} held-by marker(s)`,
    );
  }

  finish(
    [...failures, ...findings],
    `standards-oracles: ${summaries.join("; ")}, every one naming a gate, a review or a person.`,
  );
};

const invoked =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invoked) {
  main();
}
