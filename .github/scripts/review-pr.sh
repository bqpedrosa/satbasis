#!/usr/bin/env bash
#
# The attended review, end to end: build the reviewable diff and the pull
# request description, run both axes and the adversarial pass, apply the gate,
# score the reviewer when its own files moved, and (with --post) record the
# verdict on the pull request and in the trail.
#
# Usage: review-pr.sh <pull-request-number> [--post] [--base <ref>]
#
#   --post        post the verdict comment and append the trail line
#   --base <ref>  the fixed point's branch (default: master)
#
# Environment: OUT_DIR (default .review), REPO (default bqpedrosa/zk-sats),
# REVIEW_POSTURE (default worker), ADVERSARIAL (default 1), plus the model and
# thinking overrides run-review.sh reads.
#
# The reviewer's own eval runs under OUT_DIR/eval, never over OUT_DIR: the eval
# replays fixtures, and sharing the directory let a fixture's report be the one
# a --post run sent to the pull request.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/lib.sh
. "$SCRIPT_DIR/lib.sh"

REPO="${REPO:-bqpedrosa/zk-sats}"
BASE_REF="${BASE_REF:-master}"
POST=0
PR_NUMBER=""

while [ $# -gt 0 ]; do
  case "$1" in
    --post)
      POST=1
      shift
      ;;
    --base)
      BASE_REF="${2:?--base needs a ref}"
      shift 2
      ;;
    -h | --help)
      sed -n '2,19p' "$0"
      exit 0
      ;;
    *[!0-9]* | '')
      printf '::error::expected a pull request number, got %s\n' "${1:-}" >&2
      exit 2
      ;;
    *)
      PR_NUMBER="$1"
      shift
      ;;
  esac
done

if [ -z "$PR_NUMBER" ]; then
  printf 'usage: review-pr.sh <pull-request-number> [--post] [--base <ref>]\n' >&2
  exit 2
fi

export OUT_DIR REPO PR_NUMBER

reviewer_files_changed() {
  changed_files_from_diff "$1" |
    grep -Eq '^(\.github/|\.agents/skills/code-review/|CONTRIBUTING\.md$)'
}

printf '=== build the reviewable diff and the description (base %s) ===\n' "$BASE_REF"
BASE_REF="$BASE_REF" bash "$SCRIPT_DIR/build-review-diff.sh"

gh pr view "$PR_NUMBER" --repo "$REPO" \
  --json title,body,url \
  --jq '"# " + .title + "\n\n" + (if (.body // "") == "" then "(no description)" else .body end) + "\n\n" + .url' \
  > "$OUT_DIR/pr-description.md"

printf '\n=== run both axes, then the re-check ===\n'
REVIEW_POSTURE="${REVIEW_POSTURE:-worker}" ADVERSARIAL="${ADVERSARIAL:-1}" \
  bash "$SCRIPT_DIR/run-review.sh"

printf '\n=== apply the gate ===\n'
gate=0
if ! bash "$SCRIPT_DIR/check-verdict.sh"; then
  gate=1
fi

if reviewer_files_changed "$OUT_DIR/diff.patch"; then
  printf "\n=== the reviewer's own files moved: score the reviewer ===\n"
  EVAL_OUT_DIR="$OUT_DIR/eval" bash "$SCRIPT_DIR/eval-review.sh"
fi

if [ "$POST" = "1" ]; then
  if [ "$gate" -ne 0 ]; then
    printf '::error::the gate failed; not posting. Fix the findings and run again.\n' >&2
    exit 1
  fi
  printf '\n=== record the verdict ===\n'
  bash "$SCRIPT_DIR/post-review.sh"
  HEAD_SHA="$(git rev-parse HEAD)" bash "$SCRIPT_DIR/record-metrics.sh"
fi

if [ "$gate" -ne 0 ]; then
  printf '\nThe gate failed: fix the findings above and run again.\n' >&2
  exit 1
fi

printf '\nThe gate passed.\n'
