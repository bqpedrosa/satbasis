# fix(ci): resolve the review base without persisted checkout credentials

## What this changes

`build-review-diff.sh` no longer fetches the base branch itself. It resolves the base commit from `origin/$BASE_REF`, falls back to the pull request's base sha passed as `BASE_SHA_HINT`, and fails with a clear message when neither is present. The workflow fetches the base branch explicitly with a token in an `http.extraheader`, so no credentials are persisted in the checkout.

## Acceptance criteria

- [x] `build-review-diff.sh` resolves the base from `origin/$BASE_REF`, or from `BASE_SHA_HINT`, and errors clearly when neither exists.
- [x] The workflow fetches the base branch before building the diff.
- [x] The fetch does not persist checkout credentials.

## Out of scope

- Changing which files are reviewable.
