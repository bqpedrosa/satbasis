# Issue Tracker

The issue tracker for this repository is **GitHub Issues** on `bqpedrosa/zk-sats`.

Agents reviewing or working on a change use this file to turn an issue reference into a spec.

## Fetching an issue

```bash
gh issue view <number> --json number,title,body,state,labels,url
```

Add `--comments` to include the discussion when a decision was made in the thread.

Requires a token with `issues: read`. In CI the workflow token already has it.

## Finding the issue for a change

Issue references appear in, in order of trust:

1. Commit messages on the branch: `Closes #12`, `Refs #12`, `(#12)`.
2. The pull request body or title.
3. Nowhere — then there is no issue to fetch.

```bash
git log <merge-base>..HEAD --format=%B
```

## CI behaviour

The AI review workflow does not fetch issues. It compares the diff against the pull request description (`.review/pr-description.md`) and `CONTRIBUTING.md`, so the review step never needs an API token. Use this file when running the `code-review` skill locally and you want to pull the originating issue.

## When there is no issue

In CI the pull request description is the spec. The Spec axis reports `no spec available` when the description states no intent. Do not invent requirements that neither the issue nor the pull request asked for.
