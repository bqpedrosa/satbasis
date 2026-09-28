#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

. "$SCRIPT_DIR/lib.sh"

FIXTURE_DIR="${FIXTURE_DIR:-$REPO_ROOT/.github/ai-review/eval}"

if [ ! -f "$FIXTURE_DIR/fixture.env" ]; then
  printf '::error::eval fixture is missing %s/fixture.env\n' "$FIXTURE_DIR" >&2
  exit 1
fi
. "$FIXTURE_DIR/fixture.env"

for file in pr-description.md expected-findings.json; do
  if [ ! -f "$FIXTURE_DIR/$file" ]; then
    printf '::error::eval fixture is missing %s/%s\n' "$FIXTURE_DIR" "$file" >&2
    exit 1
  fi
done

cd "$REPO_ROOT"

for sha in "$FIXTURE_BASE" "$FIXTURE_HEAD"; do
  if ! git cat-file -e "$sha^{commit}" 2>/dev/null; then
    printf '::error::fixture commit %s is not in this checkout; fetch %s before running the eval\n' "$sha" "$FIXTURE_REF" >&2
    exit 1
  fi
done

mkdir -p "$OUT_DIR"
BASE_SHA="$FIXTURE_BASE" HEAD_SHA="$FIXTURE_HEAD" bash "$SCRIPT_DIR/build-review-diff.sh"
cp "$FIXTURE_DIR/pr-description.md" "$OUT_DIR/pr-description.md"

bash "$SCRIPT_DIR/run-review.sh"

cat "$OUT_DIR/agent-output.md"

node "$SCRIPT_DIR/eval-assert.mjs" \
  "$OUT_DIR/agent-output.md" \
  "$OUT_DIR/verdict.env" \
  "$FIXTURE_DIR/expected-findings.json"
