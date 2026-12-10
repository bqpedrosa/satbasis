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
# the failure changing. A failing scenario then names its cause beneath the
# signature — the report's own error text, one `cause: ` line at a time — which
# docs/agents/adr/0022 records. The cause is inert text beside the counted lines:
# every cause line carries the `cause: ` prefix, so no cause line matches `PASS `
# or `FAIL ` and the signature set is the whole of what the engine counts. The
# pass lines carry the gate the same signature names, so
# a green verify leaves a record of what it ran: without them a passed run could
# not say which checks were green, and the review re-ran them (dark-factory #91).
#
# A cause line answers only the question its own error text answers, so a red
# integration run keeps the bytes behind it: the JSON report and the gate's
# stderr are written to `.factory/verify/<run-id>/<attempt>/` — `report.json` and
# `stderr.log` — where `<attempt>` is one more than the highest integer that run's
# directory already holds, so the newest attempt is always the highest and the
# oldest removed on write can never be the one just written, and that directory is
# printed as one `  retained: ` line after the FAIL lines. Retention is bounded:
# the last five attempts per run id, the oldest removed on write, so repeated red
# rounds cannot grow the tree without limit. A green run creates no directory and
# leaves nothing behind. `.factory/` is
# gitignored, so a red run cannot dirty the tree it judged, and nothing is written
# under `.factory/runs/<id>/`, which is the engine's own record and must not have
# a second one to disagree with. The report itself is never printed: it is large,
# and a stage's context is what pays for it.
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
# A docs-only delivery runs lint alone: `scripts/docs-only-change.mjs` classifies
# the changed paths against the merge-base with `origin/master` — the committed
# diff `base..HEAD` union the uncommitted `git diff --name-only HEAD` — and when
# every path is markdown, the typecheck, build, unit, integration and coverage
# gates do not run and print nothing, as the coverage gate above already does
# when it does not run. Lint stays: it carries the standards-oracle, boundary
# and catalogue checks a docs diff can fail. A changed set that cannot be
# determined — no merge-base, a failed diff — is not docs-only, and neither is
# an empty one, so any failure in the determination runs the full sequence
# below (docs/agents/adr/0029).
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

# Whether this delivery changed only markdown. The changed set is the committed
# diff against the merge-base with `origin/master` unioned with the uncommitted
# diff against HEAD; any failure in determining it — no merge-base, a failed
# diff, the classifier itself failing — reads as not docs-only, so the caller
# runs the full sequence. The classifier also reads an empty set that way.
is_docs_only_change() {
  local base committed uncommitted
  base="$(git merge-base HEAD origin/master 2>/dev/null)" || return 1
  [ -n "$base" ] || return 1
  committed="$(git diff --name-only "$base..HEAD" 2>/dev/null)" || return 1
  uncommitted="$(git diff --name-only HEAD 2>/dev/null)" || return 1
  { printf '%s\n' "$committed"; printf '%s\n' "$uncommitted"; } |
    node scripts/docs-only-change.mjs >/dev/null 2>&1
}

# Checks without test names carry the check itself as the signature.
check lint pnpm lint

# A docs-only delivery exits with lint's verdict: the gates below did not run,
# so they print nothing.
if is_docs_only_change; then
  exit "$failed"
fi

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

# The attempts a run id has already kept, lowest first: the integers its own
# directory holds, because an interrupted attempt leaves a name that is not one.
attempts_of() {
  ls -1 "$1" 2>/dev/null | grep -E '^[0-9]+$' | sort -n
}

# Keep one red attempt's report and stderr, print the directory, and prune the
# run id's older attempts so at most five remain. Prints nothing when the
# directory cannot be written: the FAIL lines are the verdict and stay as they are.
retain_artifacts() {
  local id="${1:-no-run-id}" report="$2" gate_err="$3"
  local base=".factory/verify/$id"
  local attempt dir oldest highest

  # One more than the highest attempt this run id holds: the prune below takes the
  # lowest, so a monotonic attempt is the one number it can never reach.
  highest="$(attempts_of "$base" | tail -n 1)"
  attempt=$((${highest:-0} + 1))
  dir="$base/$attempt"

  if ! mkdir -p "$dir" ||
    ! cp "$report" "$dir/report.json" ||
    ! cp "$gate_err" "$dir/stderr.log"; then
    rm -rf -- "$dir"
    return 0
  fi

  while [ "$(attempts_of "$base" | wc -l)" -gt 5 ]; do
    oldest="$(attempts_of "$base" | head -n 1)"
    [ -n "$oldest" ] || break
    rm -rf -- "$base/$oldest"
  done

  printf '%s\n' "$dir"
}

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
  retained="$(retain_artifacts "$run_id" "$log" "$err")"
  signatures="$(node scripts/playwright-failures.mjs "$err" <"$log")"
  if [ -z "$signatures" ]; then
    cat "$err"
    printf 'FAIL integration\n'
  else
    printf '%s\n' "$signatures"
  fi
  if [ -n "$retained" ]; then
    printf '  retained: %s\n' "$retained"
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
