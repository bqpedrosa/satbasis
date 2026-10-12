#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"

: "${REPO:?REPO must be set to owner/name}"
: "${PR_NUMBER:?PR_NUMBER must be set}"
: "${AUTHOR:?AUTHOR must be set to the pull request author}"

PROTECTED_LIST="${PROTECTED_LIST:-$OUT_DIR/protected-paths.txt}"

approvers="$(gh api "repos/$REPO/pulls/$PR_NUMBER/reviews" --paginate \
  --jq '[.[] | {u: .user.login, s: .state}] | group_by(.u) | map(last) | map(select(.s == "APPROVED")) | .[].u')"

approved_by=""
login=""
for login in $approvers; do
  if [ "$login" = "$AUTHOR" ]; then
    continue
  fi
  permission="$(gh api "repos/$REPO/collaborators/$login/permission" --jq '.permission' 2>/dev/null || printf 'none')"
  case "$permission" in
    admin|maintain|write)
      approved_by="$login"
      break
      ;;
  esac
done

if [ -z "$approved_by" ]; then
  printf '::error::This pull request edits oracle files and has no approval from a maintainer. Ask a maintainer to review the oracle diff, or split it into its own pull request.\n'
  if [ -f "$PROTECTED_LIST" ]; then
    sed 's/^/  /' "$PROTECTED_LIST" >&2
  fi
  exit 1
fi

printf 'Oracle change approved by %s\n' "$approved_by"
