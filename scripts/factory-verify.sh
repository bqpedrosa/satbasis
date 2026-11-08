#!/usr/bin/env bash
#
# The factory's verify stage for zk-sats.
#
# The engine's contract is small: exit zero when the change is good, and print
# one line per gate —
#
#     PASS <gate>
#     FAIL <signature>
#
# The failure lines carry the signatures: the engine counts them, and the same one
# on three attempts stops the run and calls the approach unsound, so a signature
# is a stable, specific key: a file and a test name, or the name of a check that
# has no test name. Never a line number or an error message, which change without
# the failure changing. The pass lines carry the gate the same signature names, so
# a green verify leaves a record of what it ran: without them a passed run could
# not say which checks were green, and the review re-ran them (dark-factory #91).
#
# A gate that passes prints one PASS line and a gate that fails prints its FAIL
# lines, never both.
#
# The changed-files mutation pass runs here, last. docs/agents/adr/0014 supersedes
# ADR-0010 because the run is affordable once it mutates only the changed files: a
# two-file run costs about two minutes against this stage's 2,400 s bound. It fails
# when a mutable file the change touches carries a line no test executes, which is
# the file-level rule CI's changed-files workflow applies, so a green verify cannot
# still be refused by CI for it. `pnpm check:mutation-evidence` remains the command
# a person runs to have a report judged without paying for the run.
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
  else
    printf 'PASS %s\n' "$signature"
  fi
}

# Checks without test names carry the check itself as the signature.
check lint pnpm lint
check typecheck pnpm typecheck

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
else
  printf 'PASS unit\n'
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
else
  printf 'PASS integration\n'
fi
rm -f "$log" "$err"

# The mutation pass prints its own lines, and the pass names the files it could
# not clear. A module that dies without printing one is the gate failing to
# start, which is a FAIL rather than a silent green.
log="$(mktemp)"
if node scripts/mutation-changed.mjs >"$log" 2>&1; then
  cat "$log"
else
  cat "$log"
  if ! grep -q '^FAIL ' "$log"; then
    printf 'FAIL mutation-changed\n'
  fi
  failed=1
fi
rm -f "$log"

exit "$failed"
