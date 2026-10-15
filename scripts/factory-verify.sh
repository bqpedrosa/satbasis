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
# Mutation is deliberately not here. A changed-files run costs minutes and
# verify runs on every loop-back, so the pull-request mutation workflows own it.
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

exit "$failed"
