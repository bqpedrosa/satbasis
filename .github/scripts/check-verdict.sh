#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

if [ ! -f "$OUT_DIR/verdict.env" ]; then
  printf '::error::%s is missing; parse-verdict.sh did not run\n' "$OUT_DIR/verdict.env" >&2
  exit 1
fi

. "$OUT_DIR/verdict.env"

report=""
if [ -f "$OUT_DIR/agent-output.md" ]; then
  report="$(cat "$OUT_DIR/agent-output.md")"
fi

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    printf '## AI review\n\n'
    printf '**Hard:** %s · **Judgement:** %s · **Spec:** %s\n\n' "$HARD" "$JUDGEMENT" "$SPEC"
    if [ -f "$OUT_DIR/stats.env" ]; then
      load_stats
      printf 'Reviewed `%s`...`HEAD` · %s file(s) · +%s/-%s · %s skipped\n\n' \
        "${MERGE_BASE:0:8}" "$FILES_REVIEWED" "$LINES_ADDED" "$LINES_REMOVED" "$FILES_SKIPPED"
    fi
    if [ -n "$report" ]; then
      printf '%s\n\n' "$report"
    fi
    if [ -f "$OUT_DIR/notes.md" ]; then
      cat "$OUT_DIR/notes.md"
      printf '\n'
    fi
  } >> "$GITHUB_STEP_SUMMARY"
fi

printf '**Hard:** %s · **Judgement:** %s · **Spec:** %s\n\n' "$HARD" "$JUDGEMENT" "$SPEC"
if [ -n "$report" ]; then
  printf '%s\n\n' "$report"
fi

if [ "$HARD" -gt 0 ]; then
  printf '::error::AI review found %s Hard finding(s). Fix them, or remove the ai-review label to skip the gate.\n' "$HARD"
  exit 1
fi

printf 'AI review passed: no Hard findings (%s judgement, %s spec).\n' "$JUDGEMENT" "$SPEC"
