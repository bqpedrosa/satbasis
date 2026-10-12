#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

: "${REPO:?REPO must be set to owner/name}"
: "${PR_NUMBER:?PR_NUMBER must be set}"

if [ ! -f "$OUT_DIR/verdict.env" ]; then
  printf 'No verdict to record.\n'
  exit 0
fi

. "$OUT_DIR/verdict.env"

PRESENT="${SPEC_PRESENT:-false}"
if [ "$PRESENT" != "true" ]; then
  PRESENT=false
fi

HEAD_SHA="${HEAD_SHA:-unknown}"

line="$(printf '{"pr":%s,"head":"%s","hard":%s,"judgement":%s,"spec":%s,"specPresent":%s}' \
  "$PR_NUMBER" "$HEAD_SHA" "$HARD" "$JUDGEMENT" "$SPEC" "$PRESENT")"

mkdir -p "$OUT_DIR"
printf '%s\n' "$line" >> "$OUT_DIR/verdict.jsonl"
printf '%s\n' "$line"

if [ -z "${AI_REVIEW_METRICS_ISSUE:-}" ]; then
  printf 'AI_REVIEW_METRICS_ISSUE is unset; the record stays in %s/verdict.jsonl\n' "$OUT_DIR"
  exit 0
fi

gh api "repos/$REPO/issues/$AI_REVIEW_METRICS_ISSUE/comments" -f body="$line" > /dev/null
printf 'Recorded on %s#%s\n' "$REPO" "$AI_REVIEW_METRICS_ISSUE"
