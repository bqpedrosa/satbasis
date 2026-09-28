#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

mkdir -p "$OUT_DIR"

if [ ! -s "$OUT_DIR/diff.patch" ]; then
  printf 'No reviewable changes after filtering.\n' > "$OUT_DIR/agent-output.md"
  cat "$OUT_DIR/agent-output.md"
  exit 0
fi

pi --print "$(cat "$SCRIPT_DIR/../prompts/review.md")" \
  --provider deepseek \
  --model deepseek-flash \
  --thinking high \
  --no-session \
  --tools read,grep,find,ls \
  --skill .agents/skills/code-review \
  --no-skills \
  --no-extensions \
  --no-prompt-templates \
  --no-context-files \
  --no-themes \
  < "$OUT_DIR/diff.patch" \
  > "$OUT_DIR/agent-output.md"

bash "$SCRIPT_DIR/parse-verdict.sh"
