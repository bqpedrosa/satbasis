import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const SOURCE = readFileSync(
  new URL("./factory-verify.sh", import.meta.url),
  "utf8",
);
const PROJECT_GATES = SOURCE.slice(SOURCE.indexOf("# BEGIN:project-gates"));
const PREFLIGHT =
  "pnpm --filter @zk-sats/web exec playwright install chromium-headless-shell";
const FIREFOX_PREFLIGHT =
  "pnpm --filter @zk-sats/web exec playwright install firefox";
const INTEGRATION_RUN = "playwright test --reporter=json";

describe("factory-verify.sh browser preflight", () => {
  it("ensures the exact headless shell below the project-gates marker, before the integration run", () => {
    const preflightAt = PROJECT_GATES.indexOf(PREFLIGHT);
    const integrationAt = PROJECT_GATES.indexOf(INTEGRATION_RUN);

    assert.notEqual(preflightAt, -1);
    assert.notEqual(integrationAt, -1);
    assert.ok(preflightAt < integrationAt);
  });

  it("ensures Firefox is installed below the project-gates marker, before the integration run", () => {
    const preflightAt = PROJECT_GATES.indexOf(FIREFOX_PREFLIGHT);
    const integrationAt = PROJECT_GATES.indexOf(INTEGRATION_RUN);

    assert.notEqual(preflightAt, -1);
    assert.notEqual(integrationAt, -1);
    assert.ok(preflightAt < integrationAt);
  });

  it("hardcodes no browser revision, so the lockfile's Playwright version decides it", () => {
    assert.equal(/chromium_headless_shell-\d+/.test(PROJECT_GATES), false);
    assert.equal(/chromium-\d+/.test(PROJECT_GATES), false);
    assert.equal(/firefox-\d+/.test(PROJECT_GATES), false);
  });

  it("fails once as FAIL browser and skips the integration gate when the install fails", () => {
    assert.notEqual(PROJECT_GATES.indexOf("printf 'FAIL browser\\n'"), -1);
    assert.notEqual(
      PROJECT_GATES.indexOf('if [ "$browser_ok" -eq 1 ]; then'),
      -1,
    );
    assert.notEqual(PROJECT_GATES.indexOf("browser_ok=0"), -1);
    assert.equal(PROJECT_GATES.split("printf 'FAIL browser\\n'").length - 1, 1);
  });

  it("carries exactly one engine browser-inventory gate below the marker", () => {
    assert.equal(
      PROJECT_GATES.split(
        "check browser-inventory node scripts/check-browser-inventory.mjs",
      ).length - 1,
      1,
    );
    assert.equal(PROJECT_GATES.indexOf("printf 'PASS browser-inventory"), -1);
    assert.match(
      PROJECT_GATES,
      /\\\[\\\[browser\\\.targets\\\]\\\][\s\S]*inventory[\s\S]*check browser-inventory node scripts\/check-browser-inventory\.mjs/,
    );
  });
});
