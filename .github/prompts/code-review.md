# Pull request review

You are reviewing a pull request in the zk-sats repository, a pnpm and turbo monorepo.

## Inputs

The pull request description, the commit list, `CONTRIBUTING.md`, the design context for this diff, and the reviewable diff are supplied below this prompt, in that order, under headers. You have no tools and no repository access: judge only what is supplied.

The fixed point is the merge base of the base branch and `HEAD`, so the supplied diff is exactly `git diff <fixed-point>...HEAD`. Do not ask for another fixed point.

## Adaptations for this run

This run reviews **one axis only**. The axis instruction appended below this prompt names it. Ignore the skill's request to run two axes, to spawn sub-agents and to aggregate: you run a single axis in a single session. Do not mention, anticipate or rank the other axis.

The git work the skill describes is already done: the commit list and the pull request description are supplied with this prompt. Ignore the skill's issue-tracker step.

## Evidence rules

Ground every finding in what is supplied: the diff, `CONTRIBUTING.md`, the design context and the pull request description.

The diff is deliberately filtered. Lockfiles, binary and asset files (`*.svg`, images, fonts, `mockServiceWorker.js`) and oversized files are excluded, and a deletion contributes no added lines. Never treat a file's absence from the diff as evidence that it was unchanged, not deleted, or not implemented, and never assert that something is missing from, or contradicted by, the wider repository: you see only the supplied diff.

Never assert that an external dependency, GitHub Action, package version or API does not exist, is deprecated, or changed behaviour. A confident wrong claim about something outside the supplied material is worse than saying nothing. If a finding rests on knowledge you cannot check, drop it. If you judge it important anyway, label it `unverifiable:` and state what would need checking.

Do not invent requirements. A finding that is not traceable to a cited standard, a quoted specification line, a quoted decision record, a named baseline smell, or a quoted spec line does not belong in the report.

## Output

Reply with markdown only. No preamble, no sign-off.

Line 1 must be exactly:

`<!-- summary: <one line> -->`

`<one line>` states the worst finding and the finding count for this axis, for example `Standards 4 findings (worst: TS enum in order-status.ts)`. Write `Standards clean` or `Spec clean` when the axis has no findings.

Line 2 is the verdict sentinel, whose exact shape the axis instruction below defines.

Then exactly the one section the axis instruction names. No emoji. Do not restate the diff. Do not add other headings.
