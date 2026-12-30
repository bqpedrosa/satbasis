#!/usr/bin/env node
// Runs the installed guidance corpus for the plan stage with telemetry off and
// temp-directory names pointed at this tree's `.factory/tmp`, because guides
// over the CLI's print limit go to `os.tmpdir()` outside the reading harness's
// allowlist and the CLI has no output-dir flag. It resolves the CLI from the
// installed package and runs from the repository root whatever directory it is
// invoked from. Pinned by scripts/mwg.test.mjs; CONTRIBUTING.md §7.2;
// ADR-0034.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE = "modern-web-guidance";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MISSING_MODULE = /^(?:ERR_)?MODULE_NOT_FOUND$/;
const NOT_INSTALLED = `mwg: ${PACKAGE} is not installed in this tree — run \`pnpm install --frozen-lockfile\` first.`;

/** Inside the repository, so the reading harness's allowlist admits it, and
 * under `.factory/`, which git ignores, so a saved guide reaches no commit. */
export const TEMP_DIRECTORY = join(ROOT, ".factory", "tmp");

/** Every name `os.tmpdir()` reads, per platform: `TMPDIR` on POSIX, `TEMP` and
 * `TMP` on Windows. Setting one of them would move the guide on POSIX alone. */
export const corpusEnv = (directory, env) => ({
  ...env,
  DISABLE_TELEMETRY: "1",
  TEMP: directory,
  TMP: directory,
  TMPDIR: directory,
});

/** The CLI as the installed package declares it in `bin`, so a version that
 * moves the file still runs; null where the tree carries no installed copy. */
export const corpusScript = (loader = createRequire(import.meta.url)) => {
  let manifest;
  try {
    manifest = loader.resolve(`${PACKAGE}/package.json`);
  } catch (error) {
    if (MISSING_MODULE.test(error.code ?? "")) return null;
    throw error;
  }
  const { bin } = JSON.parse(readFileSync(manifest, "utf8"));
  const script = typeof bin === "string" ? bin : bin?.[PACKAGE];
  if (typeof script !== "string" || script === "") {
    throw new Error(`mwg: ${PACKAGE} declares no "${PACKAGE}" bin to run.`);
  }
  return join(dirname(manifest), script);
};

/** The stage's arguments as typed. pnpm appends them verbatim, including the
 * separator of `pnpm mwg -- search …`, which is pnpm's and not the CLI's. */
export const corpusArguments = (argv) =>
  argv[0] === "--" ? argv.slice(1) : [...argv];

// `import.meta.main` reads better and is Node 22.18's, which nothing here
// declares. Below it the property is undefined, so the guard would skip every
// line below and exit 0 having printed nothing — the silence this file exists to
// end. Comparing the entry path works on any Node the tooling runs on.
const invoked =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invoked) {
  const script = corpusScript();
  if (script === null) {
    console.error(NOT_INSTALLED);
    process.exit(1);
  }
  mkdirSync(TEMP_DIRECTORY, { recursive: true });
  const { status, error } = spawnSync(
    process.execPath,
    [script, ...corpusArguments(process.argv.slice(2))],
    { env: corpusEnv(TEMP_DIRECTORY, process.env), stdio: "inherit" },
  );
  if (error !== undefined) {
    console.error(`mwg: ${error.message}`);
    process.exit(1);
  }
  // The stage reads the path the CLI printed, so a refusal has to reach it.
  process.exit(status ?? 1);
}
