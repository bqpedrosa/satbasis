#!/usr/bin/env bash

OUT_DIR="${OUT_DIR:-.review}"
STATS_FILE="$OUT_DIR/stats.env"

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
