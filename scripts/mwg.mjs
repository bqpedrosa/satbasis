#!/usr/bin/env node
// Runs the guidance corpus the plan stage is handed (CONTRIBUTING.md §7.2) with
// the three things this tree needs around it: the installed copy rather than
// `@latest`, telemetry off, and a guide too large to print saved where the
// reading harness can open it. The last is why this file exists. `retrieve`
// writes anything over 9.5 KB to the platform's temp directory, which on macOS
// resolves through `/private/var/…` to a path outside the harness's allowlist —
// and the CLI takes no output-dir flag, so the environment `os.tmpdir()` reads
// and the directory being there are the only levers (`saveRetrievedGuides` skips
// a candidate that does not exist). Both are set here, from this file's own
// location rather than the working directory, so a stage typing the same command
// from `apps/web` or from a run's worktree root lands in that tree's directory.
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
