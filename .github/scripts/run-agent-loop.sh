#!/usr/bin/env bash
#
# Implement an issue unattended: run the Implementer's workbook, review the
# change with the same harness the attended review uses, and fix the findings,
# until the review passes or the attempt budget runs out. It leaves one squashed
# commit on a branch and nothing else; a worker runs it when an unattended
# execution is wanted, and it is dormant otherwise.
#
# Expects `ISSUE=<n>`, and optionally `AGENT_DIR` (default `$OUT_DIR/agent`),
# `BASE_REF`, `MAX_ATTEMPTS`, `ATTEMPT_TIMEOUT` and `IMPLEMENT_MODEL`. It needs
# `DEEPSEEK_API_KEY`, and `gh` for the issue when `$AGENT_DIR/issue.md` is
# absent.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
# shellcheck source=.github/scripts/lib.sh
. "$SCRIPT_DIR/lib.sh"

AGENT_DIR="${AGENT_DIR:-$OUT_DIR/agent}"
export AGENT_DIR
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

if [ ! -f "$AGENT_DIR/issue.md" ]; then
  gh issue view "$ISSUE" \
    --json number,title,body,url \
    --jq '"# #" + (.number | tostring) + " " + .title + "\n\n" + (if (.body // "") == "" then "(no body)" else .body end) + "\n\n" + .url' \
    > "$AGENT_DIR/issue.md"
fi

if [ ! -f "$AGENT_DIR/design-context.md" ]; then
  node "$SCRIPT_DIR/select-design-context.mjs" "$ROOT_DIR" > "$AGENT_DIR/design-context.md"
fi

# Half-written work is worth more than none of it, so a run that stops early
# still leaves its tree on a branch.
salvage() {
  local status=$?
  if [ "$status" -eq 0 ]; then
    return 0
  fi
  printf '\nThe loop stopped early (status %s); keeping the tree it left behind.\n' "$status"
  git add -A
  git commit -q -m "chore(agents): salvage the implementer's unfinished work for #$ISSUE" 2>/dev/null || true
  git branch -f "$BRANCH" HEAD
  return "$status"
}

trap salvage EXIT

run_agent() {
  local attempt="$1"
  local prompt
  prompt="$(cat "$SCRIPT_DIR/../prompts/implement-change-unattended.md")"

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
    --skill "$ROOT_DIR/.agents/skills/implement-change" \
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
    printf '::error::the implementer is blocked: %s\n' "$(cat "$AGENT_DIR/blocked.txt")"
    exit 1
  fi

  git add -A
  if git diff --cached --quiet; then
    printf '::error::the implementer produced no change on attempt %s.\n' "$attempt"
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
git branch -f "$BRANCH" HEAD
printf '\nSquashed into one commit on %s; converged=%s\n' "$BRANCH" "$converged"
