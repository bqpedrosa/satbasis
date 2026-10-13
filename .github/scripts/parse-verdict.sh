#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

AXIS="${1:-}"

case "$AXIS" in
  standards)
    OUTPUT_FILE="$OUT_DIR/agent-output-standards.md"
    VERDICT_FILE="$OUT_DIR/verdict-standards.env"
    PAIRS=("HARD:hard" "JUDGEMENT:judgement")
    ;;
  spec)
    OUTPUT_FILE="$OUT_DIR/agent-output-spec.md"
    VERDICT_FILE="$OUT_DIR/verdict-spec.env"
    PAIRS=("SPEC:spec" "SPEC_PRESENT:specPresent")
    ;;
  adversarial)
    OUTPUT_FILE="$OUT_DIR/agent-output-adversarial.md"
    VERDICT_FILE="$OUT_DIR/verdict-adversarial.env"
    PAIRS=("ADV_HARD:hard" "ADV_JUDGEMENT:judgement" "ADV_SPEC:spec")
    ;;
  *)
    printf '::error::parse-verdict.sh needs an axis: standards, spec or adversarial\n' >&2
    exit 1
    ;;
esac

if [ ! -f "$OUTPUT_FILE" ]; then
  printf '::error::%s is missing; the %s reviewer produced no output\n' "$OUTPUT_FILE" "$AXIS" >&2
  exit 1
fi

sentinel="$(grep -m1 -oE '<!-- ai-review-verdict: .* -->' "$OUTPUT_FILE" || true)"

if [ -z "$sentinel" ]; then
  printf '::error::%s is missing the ai-review-verdict sentinel; see .github/prompts/code-review-%s.md\n' "$OUTPUT_FILE" "$AXIS" >&2
  exit 1
fi

json="${sentinel#<!-- ai-review-verdict: }"
json="${json% -->}"

extract_number() {
  local pattern="\"$1\"[[:space:]]*:[[:space:]]*([0-9]+)"
  if [[ "$json" =~ $pattern ]]; then
    printf '%s' "${BASH_REMATCH[1]}"
    return 0
  fi
  return 1
}

extract_boolean() {
  local pattern="\"$1\"[[:space:]]*:[[:space:]]*(true|false)"
  if [[ "$json" =~ $pattern ]]; then
    printf '%s' "${BASH_REMATCH[1]}"
    return 0
  fi
  return 1
}

mkdir -p "$OUT_DIR"
: > "$VERDICT_FILE"

for pair in "${PAIRS[@]}"; do
  env_name="${pair%%:*}"
  json_key="${pair#*:}"
  if [ "$json_key" = "specPresent" ]; then
    value="$(extract_boolean "$json_key")" || {
      printf '::error::ai-review-verdict is missing a boolean specPresent: %s\n' "$json" >&2
      exit 1
    }
  else
    value="$(extract_number "$json_key")" || {
      printf '::error::ai-review-verdict is missing a numeric %s: %s\n' "$json_key" "$json" >&2
      exit 1
    }
  fi
  printf '%s=%s\n' "$env_name" "$value" >> "$VERDICT_FILE"
done

printf 'Parsed %s verdict: %s\n' "$AXIS" "$(tr '\n' ' ' < "$VERDICT_FILE")"
