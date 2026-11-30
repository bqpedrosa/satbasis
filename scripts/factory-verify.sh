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
# The changed-lines coverage gate runs here, last: `scripts/coverage-changed.mjs`
# reads the unit suites' istanbul report for the changed source files under the
# package roots `scripts/lib/coverage-packages.json` names, and fails a changed
# line no test executes — one `FAIL coverage-changed:<file>:<line>` per line.
# docs/agents/adr/0020 records the decision, the numbers behind it, and the reach
# below.
#
# Unlike every other signature here, the line number is this gate's stable key: the
# defect is that line, and nothing about it changes between attempts while the
# file does. What the gate cannot see is written where its rule is stated: the unit
# reports instrument neither `apps/web/src/app/**` (where a route's own components
# are Playwright's), nor barrels, nor `apps/api/src/server.ts` and
# `src/lib/types.ts`, and a judged file the report does not carry is silent rather
# than a failure. This gate is the run's: `pnpm verify`, CI's `checks` job and
# `.githooks/pre-push` do not run it.
#
# It runs only when the unit gate passed: a red suite would otherwise be paid for
# twice, and one fault would print two signatures. A gate that did not run prints
# nothing.
#
# Scenario tests are here: a criterion labelled (scenario) is verified by the
# Playwright suite, so verify runs it. The browsers must be installed once with
# `pnpm test:integration:setup`.
#
# That suite binds a port derived from the run id the engine hands us as `$1`
# (`{id}` in factory.toml's verify command), not a fixed one. Two `factory run`s
# execute at once, each in its own worktree, and the suite reuses a server it
# finds answering, so one shared port would have the second verify reuse the
# first run's server and report a green integration gate for a tree it never
# built. The digits leading the id decide the port — 3111 plus those digits
# modulo 40, an id with no leading digits falling back to 3111 — so it stays in
# 3111..3150: clear of the 3000 a dev server takes, and of every privileged port.
# That is what keeps the dedicated port's promise true: a run is off any dev
# server on 3000 and off any other run's build, so a stale one is never reused.
#
# The build is a gate of its own, beside lint and typecheck. After
# docs/design/adr/0064 the only thing CI runs on a push to master is the setup
# action and `pnpm build`, so a tree that does not build is a red trunk the run
# that landed has to repair. A build failure costs this run one line and one
# attempt; the same failure found after the landing costs a repair round.
set -uo pipefail

failed=0
unit_ok=0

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
check build pnpm build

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
  unit_ok=0
else
  printf 'PASS unit\n'
  unit_ok=1
fi
rm -f "$log"

# Scenario tests name each failure. The JSON reporter gives the spec file and
# title, so a signature carries no line number. The port comes from the run id,
# as the header says: it keeps the run off any dev server already on 3000 and off
# the server a concurrent run started, so it never reuses a stale build.
run_id="${1:-}"
digits="${run_id%%[!0-9]*}"
port=$((3111 + (${digits:-0} % 40)))
log="$(mktemp)"
err="$(mktemp)"
if ! PLAYWRIGHT_PORT="$port" pnpm --filter @zk-sats/web exec playwright test --reporter=json >"$log" 2>"$err"; then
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

# The coverage gate prints its own lines, and a step that dies without printing
# one is the gate failing to start, which is a FAIL rather than a silent green.
if [ "$unit_ok" -eq 1 ]; then
  log="$(mktemp)"
  if node scripts/coverage-changed.mjs >"$log" 2>&1; then
    cat "$log"
  else
    cat "$log"
    if ! grep -q '^FAIL ' "$log"; then
      printf 'FAIL coverage-changed\n'
    fi
    failed=1
  fi
  rm -f "$log"
fi

exit "$failed"
