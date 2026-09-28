#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

OUTPUT_FILE="$OUT_DIR/agent-output.md"
VERDICT_FILE="$OUT_DIR/verdict.env"

if [ ! -f "$OUTPUT_FILE" ]; then
  printf '::error::%s is missing; run-review.sh produced no review output\n' "$OUTPUT_FILE" >&2
  exit 1
fi

sentinel="$(grep -m1 -oE '<!-- ai-review-verdict: .* -->' "$OUTPUT_FILE" || true)"

if [ -z "$sentinel" ]; then
  printf '::error::review output is missing the ai-review-verdict sentinel; see the output contract in .github/prompts/review.md\n' >&2
  exit 1
fi

json="${sentinel#<!-- ai-review-verdict: }"
json="${json% -->}"

extract_count() {
  local key="$1"
  local pattern="\"$key\"[[:space:]]*:[[:space:]]*([0-9]+)"
  if [[ "$json" =~ $pattern ]]; then
    printf '%s' "${BASH_REMATCH[1]}"
  else
    return 1
  fi
}

if ! hard="$(extract_count hard)" ||
  ! judgement="$(extract_count judgement)" ||
  ! spec="$(extract_count spec)"; then
  printf '::error::ai-review-verdict is not valid JSON with numeric hard/judgement/spec: %s\n' "$json" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
{
  printf 'HARD=%s\n' "$hard"
  printf 'JUDGEMENT=%s\n' "$judgement"
  printf 'SPEC=%s\n' "$spec"
} > "$VERDICT_FILE"

printf 'AI review verdict: hard=%s judgement=%s spec=%s\n' "$hard" "$judgement" "$spec"
