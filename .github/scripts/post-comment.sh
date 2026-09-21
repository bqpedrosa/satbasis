#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

REPO="${REPO:?REPO is required}"
PR_NUMBER="${PR_NUMBER:?PR_NUMBER is required}"
RUN_URL="${RUN_URL:-}"
MARKER='<!-- ai-pr-review -->'
MAX_COMMENT_BYTES="${MAX_COMMENT_BYTES:-60000}"

cap_bytes() {
  local max="$1"
  LC_ALL=C awk -v max="$max" '{ n += length($0) + 1; if (n > max) exit; print }'
}

load_stats

body="$(cat "$OUT_DIR/agent-output.md" 2>/dev/null || true)"
if [ -z "${body//[[:space:]]/}" ]; then
  body="The review runner produced no output. Check the workflow logs."
fi

summary_marker="$(printf '%s\n' "$body" | grep -m1 -oE '<!-- summary: .* -->' || true)"
headline=""
if [ -n "$summary_marker" ]; then
  headline="${summary_marker#<!-- summary: }"
  headline="${headline% -->}"
  body="$(printf '%s\n' "$body" | grep -vF -- "$summary_marker" || true)"
fi

footer="Reviewed \`${MERGE_BASE:0:8}\`...\`HEAD\` · ${FILES_REVIEWED} file(s) · +${LINES_ADDED}/-${LINES_REMOVED} · ${FILES_SKIPPED} skipped"
if [ -n "$RUN_URL" ]; then
  footer="$footer · [run]($RUN_URL)"
fi

{
  printf '%s\n' "$MARKER"
  printf '## 🤖 AI review\n\n'
  printf '%s\n\n' "$footer"
  if [ -n "$headline" ]; then
    printf '**%s**\n\n' "$headline"
  fi
  printf '<details><summary>Report</summary>\n\n'
  printf '%s\n\n' "$body"
  printf '</details>\n\n'
  if [ -f "$OUT_DIR/notes.md" ]; then
    printf '<details><summary>Coverage</summary>\n\n'
    printf '%s\n' "$(cat "$OUT_DIR/notes.md")"
    printf '\n</details>\n'
  fi
} > "$OUT_DIR/comment.md"

if [ "$(wc -c < "$OUT_DIR/comment.md")" -gt "$MAX_COMMENT_BYTES" ]; then
  cap_bytes "$MAX_COMMENT_BYTES" < "$OUT_DIR/comment.md" > "$OUT_DIR/comment.capped.md"
  printf '\n_Comment truncated to fit the GitHub comment limit._\n' >> "$OUT_DIR/comment.capped.md"
  mv "$OUT_DIR/comment.capped.md" "$OUT_DIR/comment.md"
  echo "::warning::comment exceeded ${MAX_COMMENT_BYTES} bytes and was truncated on a line boundary"
fi

existing_ids="$(gh api --paginate "repos/$REPO/issues/$PR_NUMBER/comments" \
  --jq ".[] | select(.body | startswith(\"$MARKER\")) | .id" || true)"
existing_id="$(printf '%s\n' "$existing_ids" | head -n 1)"

payload="$(jq -n --rawfile body "$OUT_DIR/comment.md" '{body: $body}')"

if [ -n "$existing_id" ]; then
  printf '%s' "$payload" | gh api -X PATCH "repos/$REPO/issues/comments/$existing_id" --input - >/dev/null
  printf 'Updated existing review comment %s\n' "$existing_id"
else
  printf '%s' "$payload" | gh api -X POST "repos/$REPO/issues/$PR_NUMBER/comments" --input - >/dev/null
  printf 'Created review comment on PR %s\n' "$PR_NUMBER"
fi
