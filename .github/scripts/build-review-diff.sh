#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

BASE_REF="${BASE_REF:-}"
BASE_SHA_OVERRIDE="${BASE_SHA:-}"
BASE_SHA_HINT="${BASE_SHA_HINT:-}"
# No size budget unless the caller sets one. The caps exist to bound a paid
# runner, so the CI execution names its own; a review over your own checkout
# reviews every file the noise filters let through, however large. The filters
# above are not budgets and always apply.
PER_FILE_LINES="${PER_FILE_LINES:-}"
TOTAL_CHANGED_LINES="${TOTAL_CHANGED_LINES:-}"

mkdir -p "$OUT_DIR"

HEAD_SHA="${HEAD_SHA:-$(git rev-parse HEAD)}"

resolve_base_sha() {
  if [ -n "$BASE_SHA_OVERRIDE" ] && git rev-parse --verify --quiet "$BASE_SHA_OVERRIDE^{commit}" >/dev/null; then
    git rev-parse "$BASE_SHA_OVERRIDE^{commit}"
    return 0
  fi
  if [ -n "$BASE_REF" ] && git rev-parse --verify --quiet "origin/$BASE_REF^{commit}" >/dev/null; then
    git rev-parse "origin/$BASE_REF^{commit}"
    return 0
  fi
  if [ -n "$BASE_SHA_HINT" ] && git rev-parse --verify --quiet "$BASE_SHA_HINT^{commit}" >/dev/null; then
    git rev-parse "$BASE_SHA_HINT^{commit}"
    return 0
  fi
  return 1
}

if ! BASE_SHA="$(resolve_base_sha)"; then
  echo "::error::cannot resolve the base commit: set BASE_SHA, or make origin/$BASE_REF or BASE_SHA_HINT present in this checkout"
  exit 1
fi

MERGE_BASE="$(git merge-base "$BASE_SHA" "$HEAD_SHA")"

NUMSTAT_ARGS=(--no-renames)
PATCH_ARGS=(--no-renames --no-color --unified=3 --no-ext-diff)

numstat() {
  git diff "${NUMSTAT_ARGS[@]}" --numstat "$MERGE_BASE...$HEAD_SHA" -- "$@"
}

EXCLUDED_PATTERNS=(
  '*.lock'
  '*-lock.json'
  '*.lock.yaml'
  '*.tsbuildinfo'
  '*.min.js'
  '*.min.css'
  '*.map'
  '*.snap'
  '*.svg'
  '*.ico'
  '*.png'
  '*.jpg'
  '*.jpeg'
  '*.gif'
  '*.webp'
  '*.woff'
  '*.woff2'
  '*.pdf'
  'pnpm-lock.yaml'
  'mockServiceWorker.js'
  'next-env.d.ts'
)

EXCLUDES=()
for pattern in "${EXCLUDED_PATTERNS[@]}"; do
  EXCLUDES+=(":(exclude,glob)**/$pattern")
done

INCLUDED=()
SKIPPED=()
LINES_ADDED=0
LINES_REMOVED=0
CHANGED_BUDGET=0

skip_file() {
  SKIPPED+=("$1"$'\t'"$2")
}

while IFS=$'\t' read -r added removed file; do
  [ -z "${file:-}" ] && continue

  if [ "$added" = "-" ] || [ "$removed" = "-" ]; then
    skip_file "$file" "binary"
    continue
  fi

  total=$((added + removed))

  if [ -n "$PER_FILE_LINES" ] && [ "$total" -gt "$PER_FILE_LINES" ]; then
    skip_file "$file" "$total changed lines, over the per-file limit of $PER_FILE_LINES"
    continue
  fi

  if [ -n "$TOTAL_CHANGED_LINES" ] && [ "$((CHANGED_BUDGET + total))" -gt "$TOTAL_CHANGED_LINES" ]; then
    skip_file "$file" "$total changed lines, over the total budget of $TOTAL_CHANGED_LINES"
    continue
  fi

  INCLUDED+=("$file")
  LINES_ADDED=$((LINES_ADDED + added))
  LINES_REMOVED=$((LINES_REMOVED + removed))
  CHANGED_BUDGET=$((CHANGED_BUDGET + total))
done < <(numstat . "${EXCLUDES[@]}")

if [ "${#INCLUDED[@]}" -eq 0 ]; then
  : > "$OUT_DIR/diff.patch"
else
  git diff "${PATCH_ARGS[@]}" "$MERGE_BASE...$HEAD_SHA" -- "${INCLUDED[@]}" > "$OUT_DIR/diff.patch"
fi

PATCH_LINES=0
if [ -s "$OUT_DIR/diff.patch" ]; then
  PATCH_LINES="$(wc -l < "$OUT_DIR/diff.patch" | tr -d ' ')"
fi

git log --no-decorate --oneline "$MERGE_BASE..$HEAD_SHA" > "$OUT_DIR/commit-log.txt"

FILES_REVIEWED="${#INCLUDED[@]}"
FILES_SKIPPED="${#SKIPPED[@]}"

write_stats

if [ "${#SKIPPED[@]}" -eq 0 ]; then
  printf 'Every changed file was reviewed.\n' > "$OUT_DIR/notes.md"
else
  {
    printf 'Not reviewed:\n\n'
    for entry in "${SKIPPED[@]}"; do
      printf -- '- `%s` — %s\n' "${entry%%$'\t'*}" "${entry#*$'\t'}"
    done
  } > "$OUT_DIR/notes.md"
fi

printf 'Reviewed %s file(s), %s added / %s removed, patch %s lines (%s skipped)\n' \
  "${#INCLUDED[@]}" "$LINES_ADDED" "$LINES_REMOVED" "$PATCH_LINES" "${#SKIPPED[@]}"
