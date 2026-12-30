#!/usr/bin/env bash
#
# The factory's verify runner, shipped by `factory init` (ADR-0327).
#
# The engine's contract is small: exit zero when the change is good, and print
# one line per gate —
#
#     PASS <gate>
#     FAIL <signature>
#
# The failure lines carry the signatures: the engine counts them, and the same
# one on three attempts stops the run, so a signature is a stable, specific
# key — a file and a test name, or the name of a check that has no test name.
# Never a line number or an error message, which change without the failure
# changing. A failing gate's own output is printed beneath its FAIL line, one
# `cause: ` line at a time: every cause line carries that prefix, so no cause
# line matches `PASS ` or `FAIL ` and the signature set is the whole of what
# the engine counts. A gate that passes prints one PASS line and a gate that
# fails prints its FAIL lines, never both.
#
# A red gate keeps its bytes: the captured output is retained under
# `.factory/verify/<run-id>/<attempt>/stderr.log`, where `<attempt>` is one
# more than the highest integer that run's directory already holds, so the
# newest attempt is always the highest and the oldest removed on write can
# never be the one just written, and that directory is printed as one
# `  retained: ` line after the FAIL lines. Retention is bounded: the last
# five attempts per run id, the oldest removed on write, so repeated red
# rounds cannot grow the tree without limit. A green run creates no
# directory and leaves nothing behind. `.factory/` is gitignored, so a red
# run cannot dirty the tree it judged.
#
# The run id is `$1` (`{id}` in factory.toml's verify command), falling back
# to `no-run-id` when a person runs this script by hand.
#
# Everything above the project-gates marker is the engine's contract and is
# judged as such by `factory check` (ADR-0327): a change there is drift from
# the shipped runner. The project's own gates live below the marker.
set -uo pipefail

failed=0
run_id="${1:-no-run-id}"

# The attempts a run id has already kept, lowest first: the integers its own
# directory holds, because an interrupted attempt leaves a name that is not one.
attempts_of() {
  ls -1 "$1" 2>/dev/null | grep -E '^[0-9]+$' | sort -n
}

# Keep one red gate's captured output and print the directory, pruning the
# run id's older attempts so at most five remain. Prints nothing when the
# directory cannot be written: the FAIL lines are the verdict and stay as
# they are.
retain_output() {
  local base=".factory/verify/$run_id"
  local attempt dir oldest highest

  # One more than the highest attempt this run id holds: the prune below
  # takes the lowest, so a monotonic attempt is the one number it can never
  # reach.
  highest="$(attempts_of "$base" | tail -n 1)"
  attempt=$((${highest:-0} + 1))
  dir="$base/$attempt"

  if ! mkdir -p "$dir" || ! cp "$1" "$dir/stderr.log"; then
    rm -rf -- "$dir"
    return 0
  fi

  while [ "$(attempts_of "$base" | wc -l | tr -d ' ')" -gt 5 ]; do
    oldest="$(attempts_of "$base" | head -n 1)"
    [ -n "$oldest" ] || break
    rm -rf -- "$base/$oldest"
  done

  printf '  retained: %s\n' "$dir"
}

# Run one gate: PASS on success; on failure, FAIL with the gate's signature,
# its output as inert cause lines, and the retained directory. The output is
# captured rather than streamed so a failing gate's lines cannot read as
# PASS or FAIL lines of their own.
check() {
  local signature="$1"
  shift
  local log
  log="$(mktemp)"
  if "$@" >"$log" 2>&1; then
    printf 'PASS %s\n' "$signature"
    rm -f "$log"
    return 0
  fi
  printf 'FAIL %s\n' "$signature"
  while IFS= read -r line; do
    printf 'cause: %s\n' "$line"
  done <"$log"
  retain_output "$log"
  rm -f "$log"
  failed=1
}

# BEGIN:project-gates
# This project's gates, preserved from its pre-template runner with
# their exact behaviour and PASS/FAIL signatures. The template helpers above
# the marker are reused only where they behave identically — `attempts_of`,
# and the `failed` and `run_id` initialisation (with no argument `run_id`
# falls back to `no-run-id` here exactly as the local runner's
# `retain_artifacts` defaulted it, and an empty argument reads the same).
# Everything else stays a local implementation below the marker, because
# the template's `check` captures a gate's output, prefixes it with
# `cause: ` and retains a `stderr.log`, where this project's `check`
# streams the gate's output and prints only PASS/FAIL; and the template's
# `retain_output` keeps only `stderr.log`, where the integration gate below
# retains the Playwright `report.json` beside it.
#
# The lint gate already runs the shipped standards-window and
# standards-oracles checks (`pnpm lint` carries both), so the template's
# default mechanism gates are not repeated here: adding them would print
# new PASS/FAIL signatures and run those checks twice.
#
# A lint-only delivery runs lint alone (docs/agents/adr/0032): when every
# changed path is markdown or the root `factory.toml` the gates below do not
# run and print nothing. The changed set is the committed diff against the
# merge-base with `origin/master` unioned with the uncommitted diff against
# HEAD; any failure in determining it reads as not lint-only. Lint stays: it
# carries the standards-oracle, standards-window, boundary and catalogue
# checks a markdown change or factory.toml can fail.
#
# Scenario tests are verified by the Playwright suite, which binds a port
# derived from the run id (3111 plus its leading digits modulo 40, clear of
# the 3000 a dev server takes), so two concurrent runs never reuse each
# other's server. The integration gate's preflight below ensures the exact
# browser it launches is installed; `pnpm test:integration:setup` remains
# the manual setup for running the suite outside this runner.
#
# The coverage gate runs last, and only when the unit gate passed: a red
# suite would otherwise be paid for twice, and one fault would print two
# signatures. It prints one `FAIL coverage-changed:<file>:<line>` per
# changed line no test executes — the line number is this gate's stable
# key — and `docs/agents/adr/0020` records the decision and its reach.
unit_ok=0

# This project's simple gates stream their output, as they always
# have: the local `check` below overrides the template's capturing one
# for lint, typecheck and build only.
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

# Whether this delivery changed only markdown or the root factory.toml. The
# changed set is the committed diff against the merge-base with `origin/master`
# unioned with the uncommitted diff against HEAD; any failure in determining
# it — no merge-base, a failed diff, the classifier itself failing — reads as
# not lint-only, so the caller runs the full sequence. The classifier also
# reads an empty set that way.
is_lint_only_change() {
  local base committed uncommitted
  base="$(git merge-base HEAD origin/master 2>/dev/null)" || return 1
  [ -n "$base" ] || return 1
  committed="$(git diff --name-only "$base..HEAD" 2>/dev/null)" || return 1
  uncommitted="$(git diff --name-only HEAD 2>/dev/null)" || return 1
  { printf '%s\n' "$committed"; printf '%s\n' "$uncommitted"; } |
    node scripts/lint-only-change.mjs >/dev/null 2>&1
}

# Checks without test names carry the check itself as the signature.
check lint pnpm lint

# A lint-only delivery exits with lint's verdict: the gates below did not run,
# so they print nothing.
if is_lint_only_change; then
  exit "$failed"
fi

# The criteria gate prints its own PASS or per-id FAIL lines; a step that dies
# without printing one is the gate failing to start, which is a FAIL rather
# than a silent green. A manual run with no run id, or a run with no criteria
# file, is nothing to judge and prints no line.
log="$(mktemp)"
if node scripts/check-criteria.mjs "$run_id" >"$log" 2>&1; then
  cat "$log"
else
  cat "$log"
  if ! grep -q '^FAIL ' "$log"; then
    printf 'FAIL criteria\n'
  fi
  failed=1
fi
rm -f "$log"

check typecheck pnpm typecheck
check build pnpm build

# The image build is credential-free, so this gate needs Docker but no token.
# It runs the build only — the smoke probes stay in scripts/image-smoke.sh on
# pull requests — and a missing or unreachable daemon fails with the build's
# error as cause lines rather than skipping (docs/design/adr/0126).
container_tag="satbasis-verify-gate:$$"
log="$(mktemp)"
if docker build --tag "$container_tag" . >"$log" 2>&1; then
  printf 'PASS container\n'
else
  printf 'FAIL container\n'
  while IFS= read -r line; do
    printf 'cause: %s\n' "$line"
  done <"$log"
  failed=1
fi
docker image rm --force "$container_tag" >/dev/null 2>&1 || true
rm -f "$log"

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

# Preflight: ensure the exact browsers the integration gate launches are
# installed before any scenario runs. `playwright install
# chromium-headless-shell` and `playwright install firefox` (the scoped
# Firefox project, #690), resolved through apps/web's lockfile-pinned
# @playwright/test, install the revisions that version launches and are
# no-ops when already present — no revision is hardcoded here, so a
# Playwright bump in the lockfile moves the requirement with it. Silent on
# success (the gate's own PASS line is the record); on failure it prints the
# install output and one `FAIL browser` signature, and the integration gate
# is skipped — running it without the browser would only re-report the same
# missing executable once per scenario (run 658: 142 signatures, one absent
# binary).
browser_ok=1
log="$(mktemp)"
if ! pnpm --filter @satbasis/web exec playwright install chromium-headless-shell >"$log" 2>&1 ||
  ! pnpm --filter @satbasis/web exec playwright install firefox >>"$log" 2>&1; then
  cat "$log"
  printf 'FAIL browser\n'
  failed=1
  browser_ok=0
fi
rm -f "$log"

# Scenario tests name each failure. The JSON reporter gives the spec file and
# title, so a signature carries no line number. The port comes from the run id,
# as the header says: it keeps the run off any dev server already on 3000 and off
# the server a concurrent run started, so it never reuses a stale build.
if [ "$browser_ok" -eq 1 ]; then
  digits="${run_id%%[!0-9]*}"
  port=$((3111 + (${digits:-0} % 40)))
  log="$(mktemp)"
  err="$(mktemp)"
  if ! PLAYWRIGHT_PORT="$port" pnpm --filter @satbasis/web exec playwright test --reporter=json >"$log" 2>"$err"; then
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
fi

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
