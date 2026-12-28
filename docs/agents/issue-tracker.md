# Issue Tracker

The issue tracker for this repository is **GitHub Issues** on `bqpedrosa/satbasis`.

Agents reviewing or working on a change use this file to turn an issue reference into a spec.

## Fetching an issue

```bash
gh issue view <number> --json number,title,body,state,labels,url
```

Add `--comments` to include the discussion when a decision was made in the thread.

Requires a token with `issues: read`. In CI the workflow token already has it.

## Sub-issues and blocking

Decomposition records a parent/child shape and the edges between children as
data on GitHub, so a reader sees the structure without opening each issue.

Make an issue a sub-issue of a parent at creation with
`gh issue create --parent <parent>`, or add an existing child afterwards with
`gh issue edit <parent> --add-sub-issue <child>` (`gh` 2.94+). On an older
`gh`, use the API fallback:
`gh api --method POST repos/bqpedrosa/satbasis/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>`,
where `<child-db-id>` is the child's numeric database id
(`gh api repos/bqpedrosa/satbasis/issues/<n> --jq .id`, not the `#number` or
`node_id`). Where sub-issues are not available, put `Part of #<parent>` at the
top of the child body.

Record a blocking edge with GitHub's native issue dependencies:
`gh api --method POST repos/bqpedrosa/satbasis/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`,
where `<blocker-db-id>` is the blocker's numeric database id (read the same
way, not the `#number` or `node_id`). GitHub reports
`issue_dependencies_summary.blocked_by` (open blockers only, the live gate);
a ticket is unblocked when every blocker is closed. Where dependencies are
not available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the
child body.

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
