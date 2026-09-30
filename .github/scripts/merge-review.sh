#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

for axis in standards spec; do
  if [ ! -f "$OUT_DIR/verdict-$axis.env" ]; then
    printf '::error::%s is missing; parse-verdict.sh %s did not run\n' "$OUT_DIR/verdict-$axis.env" "$axis" >&2
    exit 1
  fi
done

. "$OUT_DIR/verdict-standards.env"
. "$OUT_DIR/verdict-spec.env"

SUMMARY_LINE='s/^<!-- summary: \(.*\) -->$/\1/p'
section_from() {
  sed -n '/^## /,$p' "$1"
}

standards_summary="$(sed -n "$SUMMARY_LINE" "$OUT_DIR/agent-output-standards.md" | head -1)"
spec_summary="$(sed -n "$SUMMARY_LINE" "$OUT_DIR/agent-output-spec.md" | head -1)"

{
  printf '<!-- summary: %s · %s -->\n' "$standards_summary" "$spec_summary"
  printf '<!-- ai-review-verdict: {"hard":%s,"judgement":%s,"spec":%s,"specPresent":%s} -->\n' \
    "$HARD" "$JUDGEMENT" "$SPEC" "$SPEC_PRESENT"
  printf '\n'
  section_from "$OUT_DIR/agent-output-standards.md"
  printf '\n'
  section_from "$OUT_DIR/agent-output-spec.md"
} > "$OUT_DIR/agent-output.md"

{
  printf 'HARD=%s\n' "$HARD"
  printf 'JUDGEMENT=%s\n' "$JUDGEMENT"
  printf 'SPEC=%s\n' "$SPEC"
  printf 'SPEC_PRESENT=%s\n' "$SPEC_PRESENT"
} > "$OUT_DIR/verdict.env"

printf 'Merged verdict: hard=%s judgement=%s spec=%s specPresent=%s\n' \
  "$HARD" "$JUDGEMENT" "$SPEC" "$SPEC_PRESENT"
