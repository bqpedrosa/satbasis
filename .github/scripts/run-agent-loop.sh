#!/usr/bin/env bash
#
# Implement an issue, review the change with the same harness CI uses, and fix
# the findings, until the review passes or the attempt budget runs out. The
# workflow opens the pull request from the single squashed commit this leaves
# behind.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/lib.sh
. "$SCRIPT_DIR/lib.sh"

AGENT_DIR="${RUNNER_TEMP:?RUNNER_TEMP is not set}/agent"
MAX_ATTEMPTS="${MAX_ATTEMPTS:-3}"
MODEL="${IMPLEMENT_MODEL:-deepseek-flash}"
BASE_REF="${BASE_REF:-master}"
ISSUE="${ISSUE:-unknown}"

mkdir -p "$OUT_DIR" "$AGENT_DIR"

git config user.name "zk-sats agent"
git config user.email "agent@zk-sats.invalid"

base_sha="$(git rev-parse HEAD)"
converged="false"

BRANCH="${BRANCH:-agent/issue-$ISSUE}"
BUNDLE="$AGENT_DIR/agent.bundle"

# The publish job runs on a fresh runner, so the commit has to leave this one
# as an artifact. That includes a run that stops early: half-written work is
# still worth more than none of it.
record() {
  git branch -f "$BRANCH" HEAD
  git bundle create "$BUNDLE" "$BRANCH" > /dev/null
}

salvage() {
  local status=$?
  if [ "$status" -eq 0 ]; then
    return 0
  fi
  printf '\nThe loop stopped early (status %s); keeping the tree it left behind.\n' "$status"
  git add -A
  git commit -q -m "chore(ci): salvage the agent's unfinished work for #$ISSUE" 2>/dev/null || true
  record || printf '::warning::the agent work could not be bundled\n' >&2
  return "$status"
}

trap salvage EXIT

run_agent() {
  local attempt="$1"
  local prompt
  if [ "$attempt" -eq 1 ]; then
    prompt="$(cat .github/prompts/implement-issue.md)"
  else
    prompt="$(cat .github/prompts/implement-issue-fix.md)"
  fi

  {
    printf '=== ISSUE ===\n'
    cat "$AGENT_DIR/issue.md"
    printf '\n=== DESIGN CONTEXT ===\n'
    cat "$AGENT_DIR/design-context.md"
    if [ "$attempt" -gt 1 ] && [ -f "$OUT_DIR/agent-output.md" ]; then
      printf '\n=== REVIEW FINDINGS FOR THE PREVIOUS ATTEMPT ===\n'
      cat "$OUT_DIR/agent-output.md"
    fi
  } | timeout "${ATTEMPT_TIMEOUT:-45m}" pi --print "$prompt" \
    --provider deepseek \
    --model "$MODEL" \
    --thinking medium \
    --no-session \
    --no-skills \
    --no-extensions \
    --no-prompt-templates \
    --no-themes \
    --no-mcp \
    2>&1 | tee "$AGENT_DIR/output-$attempt.md"
}

for attempt in $(seq 1 "$MAX_ATTEMPTS"); do
  printf '\n=== implementer attempt %s of %s ===\n' "$attempt" "$MAX_ATTEMPTS"
  run_agent "$attempt"
  tail -n 30 "$AGENT_DIR/output-$attempt.md"

  if [ -f "$AGENT_DIR/blocked.txt" ]; then
    blocked="$(cat "$AGENT_DIR/blocked.txt")"
    printf '::error::the agent is blocked: %s\n' "$blocked"
    if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
      {
        printf '## Agent blocked on attempt %s\n\n' "$attempt"
        printf '%s\n' "$blocked"
      } >> "$GITHUB_STEP_SUMMARY"
    fi
    exit 1
  fi

  git add -A
  if git diff --cached --quiet; then
    printf '::error::the agent produced no change on attempt %s.\n' "$attempt"
    exit 1
  fi
  git commit -q -m "wip: implement #$ISSUE (attempt $attempt)"

  BASE_REF="$BASE_REF" bash "$SCRIPT_DIR/build-review-diff.sh"
  cp "$AGENT_DIR/pr-body.md" "$OUT_DIR/pr-description.md"
  bash "$SCRIPT_DIR/run-review.sh"

  if bash "$SCRIPT_DIR/check-verdict.sh"; then
    printf '\nThe review passed on attempt %s.\n' "$attempt"
    converged="true"
    break
  fi
  printf '\nThe review found findings on attempt %s; iterating.\n' "$attempt"
done

git reset --soft "$base_sha"
if [ -s "$AGENT_DIR/commit-message.txt" ]; then
  git commit -q -F "$AGENT_DIR/commit-message.txt"
else
  git commit -q -m "feat: implement #$ISSUE"
fi

printf 'CONVERGED=%s\n' "$converged" > "$AGENT_DIR/converged.env"
record
printf '\nSquashed into one commit on %s; converged=%s\n' "$BRANCH" "$converged"
printf 'Wrote %s for the publish job.\n' "$BUNDLE"
