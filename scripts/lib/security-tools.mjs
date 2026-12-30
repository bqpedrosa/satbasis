/**
 * What both security entry points share: the PATH a user-scoped install can
 * sit outside of, and the semgrep install hint. Used by scripts/security.mjs
 * and scripts/semgrep-rule-fixtures.mjs; their fixture pass is its oracle
 * (ADR-0027, ADR-0028).
 */
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

export const SEMGREP_INSTALL_HINT =
  "Install: pip install --user semgrep==1.177.0";

// A user-scoped install can sit outside PATH: pip's per-user Scripts dir, or
// the WinGet package dir. Prepend any that exist.
export const augmentPath = () => {
  const home = homedir();
  const candidates = [
    join(home, "AppData", "Roaming", "Python", "Python312", "Scripts"),
    join(home, ".local", "bin"),
    "/usr/local/bin",
    join(home, "AppData", "Local", "Microsoft", "WinGet", "Links"),
  ];
  const packages = join(
    home,
    "AppData",
    "Local",
    "Microsoft",
    "WinGet",
    "Packages",
  );

  if (existsSync(packages)) {
    for (const entry of readdirSync(packages)) {
      candidates.push(join(packages, entry));
    }
  }

  const additions = candidates.filter((dir) => existsSync(dir));

  process.env.PATH = [...additions, process.env.PATH].join(delimiter);
};
