#!/usr/bin/env bash
#
# The factory's verify stage for zk-sats.
#
# The engine's contract is small: exit zero when the change is good, and print
# one line per failure in the form
#
#     FAIL <signature>
#
# It counts signatures — the same one on three attempts stops the run and calls
# the approach unsound — so a signature is a stable, specific key: a file and a
# test name, or the name of a check that has no test name. Never a line number
# or an error message, which change without the failure changing.
#
# The Stryker run is deliberately not here: a changed-files run costs minutes
# and verify runs on every loop-back, so the implement stage makes the run and
# the pull-request mutation workflows own it in CI. What verify does own is the
# evidence for it. `pnpm check:mutation-evidence` fails when a changed source has
# no report, when the report was written from another tree, or when it holds a
# mutant no test executes. Run 181 is the reason: the report existed, the gate
# that reads it existed, and nothing in the loop ran either of them.
#
# Scenario tests are here: a criterion labelled (scenario) is verified by the
# Playwright suite, so verify runs it. The browsers must be installed once with
# `pnpm test:integration:setup`.
set -uo pipefail

failed=0

check() {
  local signature="$1"
  shift
  if ! "$@"; then
    printf 'FAIL %s\n' "$signature"
    failed=1
  fi
}

# Checks without test names carry the check itself as the signature.
check lint pnpm lint
check typecheck pnpm typecheck
check mutation-evidence pnpm check:mutation-evidence

# Unit tests name each failure. Capture the run, print it only when it failed,
# and turn each failing test into one signature.
log="$(mktemp)"
if ! pnpm test:unit >"$log" 2>&1; then
  cat "$log"
  signatures="$(grep -E '(×|✗) ' "$log" | sed -E 's/.*(×|✗)[[:space:]]+/FAIL /' || true)"
  if [ -z "$signatures" ]; then
    printf 'FAIL unit\n'
  else
    printf '%s\n' "$signatures"
  fi
  failed=1
fi
rm -f "$log"

# Scenario tests name each failure. The JSON reporter gives the spec file and
# title, so a signature carries no line number. A dedicated port keeps the run
# off any dev server already on 3000, so it never reuses a stale build.
log="$(mktemp)"
err="$(mktemp)"
if ! PLAYWRIGHT_PORT=3111 pnpm --filter @zk-sats/web exec playwright test --reporter=json >"$log" 2>"$err"; then
  signatures="$(
    node -e '
      let input = "";
      process.stdin.on("data", (chunk) => (input += chunk));
      process.stdin.on("end", () => {
        let report;
        try {
          report = JSON.parse(input);
        } catch {
          return;
        }
        const failures = [];
        const walk = (suite) => {
          for (const spec of suite.specs ?? []) {
            const failed = (spec.tests ?? []).some(
              (test) => test.status !== "expected" && test.status !== "skipped",
            );
            if (failed) {
              failures.push(`apps/web/playwright/${spec.file}::${spec.title}`);
            }
          }
          for (const child of suite.suites ?? []) walk(child);
        };
        for (const suite of report.suites ?? []) walk(suite);
        for (const failure of failures) {
          process.stdout.write(`FAIL ${failure}\n`);
        }
      });
    ' <"$log"
  )"
  if [ -z "$signatures" ]; then
    cat "$err"
    printf 'FAIL integration\n'
  else
    printf '%s\n' "$signatures"
  fi
  failed=1
fi
rm -f "$log" "$err"

exit "$failed"
