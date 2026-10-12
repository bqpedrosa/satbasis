#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

: "${REPO:?REPO must be set to owner/name}"
: "${PR_NUMBER:?PR_NUMBER must be set}"

THRESHOLD="${AI_REVIEW_LINE_THRESHOLD:-200}"
GITHUB_OUTPUT="${GITHUB_OUTPUT:-/dev/null}"
mkdir -p "$OUT_DIR"

gh api "repos/$REPO/pulls/$PR_NUMBER/files" --paginate --jq '.[].filename' > "$OUT_DIR/changed-files.txt"

oracle_hit=""
status=0
node "$SCRIPT_DIR/check-oracle-guard.mjs" .github/CODEOWNERS \
  < "$OUT_DIR/changed-files.txt" > "$OUT_DIR/protected-paths.txt" || status=$?

if [ "$status" -eq 0 ]; then
  oracle_hit=""
elif [ "$status" -eq 1 ]; then
  oracle_hit="$(head -1 "$OUT_DIR/protected-paths.txt" | cut -f1)"
else
  printf '::error::check-oracle-guard.mjs exited with %s\n' "$status" >&2
  exit "$status"
fi

labels="$(gh api "repos/$REPO/issues/$PR_NUMBER" --jq '.labels[].name')"
changed_lines="$(gh api "repos/$REPO/pulls/$PR_NUMBER" --jq '.additions + .deletions')"

required=false
reason=""

if [ -n "$oracle_hit" ]; then
  required=true
  reason="the change touches the oracle file $oracle_hit"
elif printf '%s\n' "$labels" | grep -qx 'ai-review'; then
  required=true
  reason="the pull request carries the ai-review label"
elif [ "$changed_lines" -gt "$THRESHOLD" ]; then
  required=true
  reason="$changed_lines changed lines, over the threshold of $THRESHOLD"
else
  reason="$changed_lines changed lines, no oracle file, no ai-review label"
fi

printf 'required=%s\n' "$required" >> "$GITHUB_OUTPUT"
printf 'reason=%s\n' "$reason" >> "$GITHUB_OUTPUT"

{
  printf 'REQUIRED=%s\n' "$required"
  printf 'REASON=%s\n' "$reason"
} > "$OUT_DIR/review-decision.env"

if [ "$required" = "true" ]; then
  printf 'Review required: %s\n' "$reason"
  exit 0
fi

{
  printf '<!-- summary: review skipped (%s) -->\n' "$reason"
  printf '<!-- ai-review-verdict: {"hard":0,"judgement":0,"spec":0,"specPresent":false} -->\n'
  printf '\n## AI review\n\nSkipped. %s\n' "$reason"
} > "$OUT_DIR/agent-output.md"

{
  printf 'HARD=0\n'
  printf 'JUDGEMENT=0\n'
  printf 'SPEC=0\n'
  printf 'SPEC_PRESENT=false\n'
} > "$OUT_DIR/verdict.env"

printf 'Review skipped: %s\n' "$reason"
