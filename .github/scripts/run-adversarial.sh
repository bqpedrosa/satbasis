#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

{
  printf '=== REVIEW REPORT ===\n'
  cat "$OUT_DIR/agent-output.md"
  printf '\n=== PULL REQUEST DESCRIPTION ===\n'
  cat "$OUT_DIR/pr-description.md"
  printf '\n=== DESIGN CONTEXT ===\n'
  cat "$OUT_DIR/design-context.md"
  printf '\n=== DIFF ===\n'
  cat "$OUT_DIR/diff.patch"
} | pi --print "$(cat "$SCRIPT_DIR/../prompts/code-review-adversarial.md")" \
  --provider deepseek \
  --model "${ADVERSARIAL_MODEL:-deepseek-flash}" \
  --thinking medium \
  --no-session \
  --no-tools \
  --no-skills \
  --no-extensions \
  --no-prompt-templates \
  --no-context-files \
  --no-themes \
  > "$OUT_DIR/agent-output-adversarial.md"

cat "$OUT_DIR/agent-output-adversarial.md"

bash "$SCRIPT_DIR/parse-verdict.sh" adversarial

. "$OUT_DIR/verdict.env"
. "$OUT_DIR/verdict-adversarial.env"

clamp() {
  if [ "$1" -lt "$2" ]; then
    printf '%s' "$1"
  else
    printf '%s' "$2"
  fi
}

final_hard="$(clamp "$ADV_HARD" "$HARD")"
final_judgement="$(clamp "$ADV_JUDGEMENT" "$JUDGEMENT")"
final_spec="$(clamp "$ADV_SPEC" "$SPEC")"

SUMMARY_LINE='s/^<!-- summary: \(.*\) -->$/\1/p'
standards_summary="$(sed -n "$SUMMARY_LINE" "$OUT_DIR/agent-output-standards.md" | head -1)"
spec_summary="$(sed -n "$SUMMARY_LINE" "$OUT_DIR/agent-output-spec.md" | head -1)"
report="$(sed -n '/^## /,$p' "$OUT_DIR/agent-output.md")"
recheck="$(sed -n '/^## /,$p' "$OUT_DIR/agent-output-adversarial.md")"

{
  printf '<!-- summary: %s · %s -->\n' "$standards_summary" "$spec_summary"
  printf '<!-- ai-review-verdict: {"hard":%s,"judgement":%s,"spec":%s,"specPresent":%s} -->\n' \
    "$final_hard" "$final_judgement" "$final_spec" "$SPEC_PRESENT"
  printf '\n%s\n\n%s\n' "$report" "$recheck"
} > "$OUT_DIR/agent-output.md"

{
  printf 'HARD=%s\n' "$final_hard"
  printf 'JUDGEMENT=%s\n' "$final_judgement"
  printf 'SPEC=%s\n' "$final_spec"
  printf 'SPEC_PRESENT=%s\n' "$SPEC_PRESENT"
} > "$OUT_DIR/verdict.env"

printf 'Adversarial verdict: hard=%s (was %s) judgement=%s (was %s) spec=%s (was %s)\n' \
  "$final_hard" "$HARD" "$final_judgement" "$JUDGEMENT" "$final_spec" "$SPEC"
