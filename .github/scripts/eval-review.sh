#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
EVAL_DIR="${EVAL_DIR:-$REPO_ROOT/.github/code-review/eval}"

# The eval replays fixtures through the same harness, so it must not share
# OUT_DIR with a real review: the last case would leave its report where
# post-review.sh reads. It runs under its own directory, and each case's
# archive lives under it.
OUT_DIR="${EVAL_OUT_DIR:-$REPO_ROOT/.review/eval}"

if [ ! -d "$EVAL_DIR" ]; then
  printf '::error::eval directory %s is missing\n' "$EVAL_DIR" >&2
  exit 1
fi

CASE_DIRS=()
for case_dir in "$EVAL_DIR"/*/; do
  [ -f "$case_dir/fixture.env" ] || continue
  CASE_DIRS+=("${case_dir%/}")
done

if [ "${#CASE_DIRS[@]}" -eq 0 ]; then
  printf '::error::no case with a fixture.env found under %s\n' "$EVAL_DIR" >&2
  exit 1
fi

cd "$REPO_ROOT"

failures=0

for case_dir in "${CASE_DIRS[@]}"; do
  case_name="$(sed -n 's/^CASE_NAME=//p' "$case_dir/fixture.env")"
  [ -n "$case_name" ] || case_name="$(basename "$case_dir")"
  printf '\n===== eval case: %s =====\n' "$case_name"

  (
    set -euo pipefail
    . "$case_dir/fixture.env"

    for file in diff.patch commit-log.txt pr-description.md expected-findings.json; do
      if [ ! -f "$case_dir/$file" ]; then
        printf '::error::%s is missing %s\n' "$case_dir" "$file" >&2
        exit 1
      fi
    done

    # Each case runs through the same harness under its own directory, so
    # the last case cannot leave its report where a real review's post reads.
    # Clear the previous case's run artifacts; keep the archives under
    # `$OUT_DIR/cases/`.
    mkdir -p "$OUT_DIR"
    rm -f "$OUT_DIR"/agent-output*.md "$OUT_DIR"/verdict*.env \
      "$OUT_DIR/diff.patch" "$OUT_DIR/commit-log.txt" \
      "$OUT_DIR/pr-description.md" "$OUT_DIR/stats.env" "$OUT_DIR/notes.md"
    export OUT_DIR

    cp "$case_dir/diff.patch" "$OUT_DIR/diff.patch"
    cp "$case_dir/commit-log.txt" "$OUT_DIR/commit-log.txt"
    cp "$case_dir/pr-description.md" "$OUT_DIR/pr-description.md"

    # A fixture replays a diff whose defect is already fixed in the working
    # tree, so a reviewer that can read the repository would score a false pass.
    # The eval scores the isolated posture whatever the caller set.
    REVIEW_POSTURE=isolated
    export REVIEW_POSTURE

    bash "$SCRIPT_DIR/run-review.sh"

    archive="$OUT_DIR/cases/$case_name"
    mkdir -p "$archive"
    cp "$OUT_DIR/agent-output.md" "$archive/agent-output.md"
    cp "$OUT_DIR/verdict.env" "$archive/verdict.env"

    node "$SCRIPT_DIR/eval-assert.mjs" \
      "$archive/agent-output.md" \
      "$archive/verdict.env" \
      "$case_dir/expected-findings.json"
  ) || failures=$((failures + 1))
done

if [ "$failures" -ne 0 ]; then
  printf '::error::%s of %s eval case(s) failed\n' "$failures" "${#CASE_DIRS[@]}" >&2
  exit 1
fi

printf 'All %s eval case(s) passed\n' "${#CASE_DIRS[@]}"
