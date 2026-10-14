#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

mkdir -p "$OUT_DIR"

resolve_posture

# One explicit skill, no extensions, in either posture: the review loads the
# vendored procedure and must not be steered by project code.
AXIS_FLAGS=(
  --no-session
  --skill .agents/skills/code-review
  --no-skills
  --no-extensions
  --no-prompt-templates
  --no-themes
)

printf 'Review posture: %s\n' "$POSTURE"

if [ ! -s "$OUT_DIR/diff.patch" ]; then
  printf 'No reviewable changes after filtering.\n' > "$OUT_DIR/agent-output.md"
  {
    printf 'HARD=0\n'
    printf 'JUDGEMENT=0\n'
    printf 'SPEC=0\n'
    printf 'SPEC_PRESENT=false\n'
  } > "$OUT_DIR/verdict.env"
  cat "$OUT_DIR/agent-output.md"
  exit 0
fi

changed_files_from_diff "$OUT_DIR/diff.patch" |
  node "$SCRIPT_DIR/select-design-context.mjs" "$SCRIPT_DIR/../.." > "$OUT_DIR/design-context.md"

run_axis() {
  local axis="$1"
  local model="$2"
  local axis_prompt="$3"
  local prompt

  prompt="$(cat "$SCRIPT_DIR/../prompts/code-review.md" "$POSTURE_PROMPT" "$SCRIPT_DIR/../prompts/$axis_prompt")"

  {
    printf '=== PULL REQUEST DESCRIPTION ===\n'
    cat "$OUT_DIR/pr-description.md"
    printf '\n=== COMMIT LIST ===\n'
    cat "$OUT_DIR/commit-log.txt"
    printf '\n=== CONTRIBUTING.md ===\n'
    cat "$SCRIPT_DIR/../../CONTRIBUTING.md"
    printf '\n=== DESIGN CONTEXT ===\n'
    cat "$OUT_DIR/design-context.md"
    printf '\n=== DIFF ===\n'
    cat "$OUT_DIR/diff.patch"
  } | pi --print "$prompt" \
    --provider deepseek \
    --model "$model" \
    --thinking "${REVIEW_THINKING:-$POSTURE_THINKING}" \
    ${POSTURE_FLAGS[@]+"${POSTURE_FLAGS[@]}"} \
    "${AXIS_FLAGS[@]}" \
    > "$OUT_DIR/agent-output-$axis.md"

  bash "$SCRIPT_DIR/parse-verdict.sh" "$axis"
}

run_axis standards "${STANDARDS_MODEL:-deepseek-flash}" code-review-standards.md &
standards_pid=$!
run_axis spec "${SPEC_MODEL:-deepseek-flash}" code-review-spec.md &
spec_pid=$!

standards_status=0
spec_status=0
wait "$standards_pid" || standards_status=$?
wait "$spec_pid" || spec_status=$?

if [ "$standards_status" -ne 0 ] || [ "$spec_status" -ne 0 ]; then
  printf '::error::axis review failed (standards=%s, spec=%s)\n' "$standards_status" "$spec_status" >&2
  exit 1
fi

bash "$SCRIPT_DIR/merge-review.sh"

if [ "${ADVERSARIAL:-0}" = "1" ]; then
  . "$OUT_DIR/verdict.env"
  if [ "${HARD:-0}" -gt 0 ] || [ "${SPEC:-0}" -gt 0 ]; then
    bash "$SCRIPT_DIR/run-adversarial.sh" ||
      printf '::warning::adversarial re-check failed; keeping the merged verdict\n' >&2
  else
    printf 'Adversarial re-check skipped: nothing to retract.\n'
  fi
fi

cat "$OUT_DIR/agent-output.md"
