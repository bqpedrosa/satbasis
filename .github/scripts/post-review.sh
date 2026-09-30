#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

: "${REPO:?REPO must be set to owner/name}"
: "${PR_NUMBER:?PR_NUMBER must be set}"

if [ ! -s "$OUT_DIR/agent-output.md" ]; then
  printf 'Nothing to post: %s/agent-output.md is missing or empty\n' "$OUT_DIR"
  exit 0
fi

MARKER='<!-- ai-review-report -->'
body="$(printf '%s\n%s\n' "$MARKER" "$(cat "$OUT_DIR/agent-output.md")")"

existing_id="$(gh api "repos/$REPO/issues/$PR_NUMBER/comments" \
  --paginate \
  --jq ".[] | select(.body | startswith(\"$MARKER\")) | .id" \
  | head -1)"

payload="$(printf '%s' "$body" | jq -Rs '{body: .}')"

if [ -n "$existing_id" ]; then
  printf '%s' "$payload" | gh api -X PATCH "repos/$REPO/issues/comments/$existing_id" --input - > /dev/null
  printf 'Updated AI review comment %s\n' "$existing_id"
else
  printf '%s' "$payload" | gh api -X POST "repos/$REPO/issues/$PR_NUMBER/comments" --input - > /dev/null
  printf 'Posted AI review comment on %s#%s\n' "$REPO" "$PR_NUMBER"
fi
