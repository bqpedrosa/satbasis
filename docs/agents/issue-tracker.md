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

## What the review fetches

The review does not fetch issues. It judges the Spec axis against the run's criteria (the `review` stage) or the pull request description (`factory review <pr>`), so it never needs an API token. Use this file when you want to pull the originating issue into a run.

## When there is no issue

The pull request description is the spec for `factory review <pr>`. The Spec axis reports `No spec available.` when the description states no intent. Do not invent requirements that neither the issue nor the pull request asked for.
