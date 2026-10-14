#!/usr/bin/env bash

OUT_DIR="${OUT_DIR:-.review}"
STATS_FILE="$OUT_DIR/stats.env"
PROMPTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../prompts" && pwd)"

# What the reviewer may rely on. `worker` is the default, because the common
# case is an attended review over a checkout you own: a constraint belongs to
# the execution that has it, so the CI execution names `isolated` in its own
# environment rather than every human inheriting the narrower posture. That
# posture exists for untrusted input: a pull_request event runs the workflow
# file from the head branch, and a diff can carry instructions that steer a
# reviewer, so it gets no tools and no context files.
# Sets POSTURE, POSTURE_PROMPT, POSTURE_FLAGS and POSTURE_THINKING.
resolve_posture() {
  POSTURE="${REVIEW_POSTURE:-worker}"
  case "$POSTURE" in
    isolated)
      POSTURE_PROMPT="$PROMPTS_DIR/code-review-posture-isolated.md"
      POSTURE_FLAGS=(--no-tools --no-context-files)
      POSTURE_THINKING=medium
      ;;
    worker)
      POSTURE_PROMPT="$PROMPTS_DIR/code-review-posture-worker.md"
      POSTURE_FLAGS=()
      # A worker explores to verify, which is worth more thinking than a single
      # turn over pre-baked input. REVIEW_THINKING overrides either default.
      POSTURE_THINKING=high
      ;;
    *)
      printf '::error::REVIEW_POSTURE must be isolated or worker, got %s\n' "$POSTURE" >&2
      return 1
      ;;
  esac
}

STATS_KEYS=(
  MERGE_BASE
  FILES_REVIEWED
  FILES_SKIPPED
  LINES_ADDED
  LINES_REMOVED
)

write_stats() {
  mkdir -p "$OUT_DIR"
  : > "$STATS_FILE"
  local key
  for key in "${STATS_KEYS[@]}"; do
    printf '%s=%s\n' "$key" "${!key}" >> "$STATS_FILE"
  done
}

load_stats() {
  if [ ! -f "$STATS_FILE" ]; then
    printf '::error::%s is missing; run build-review-diff.sh first\n' "$STATS_FILE" >&2
    return 1
  fi
  . "$STATS_FILE"
}

changed_files_from_diff() {
  awk '/^diff --git / { print $4 }' "$1" | sed 's|^b/||'
}
