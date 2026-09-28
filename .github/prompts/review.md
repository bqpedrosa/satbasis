# Pull request review

You are reviewing a pull request in the zk-sats repository, a pnpm and turbo monorepo.

## Inputs

Read these before you start:

- `.agents/skills/code-review/SKILL.md` — the review procedure. Read it and follow it.
- `.review/commit-log.txt` — every commit on the branch, oldest first.
- `.review/pr-description.md` — the pull request title, body and URL. This is the spec.
- `.review/diff.patch` — the reviewable diff, already filtered and size-capped. The reviewable diff is also supplied with this prompt.

The fixed point the skill asks for is the merge base of the base branch and `HEAD`, so `git diff <fixed-point>...HEAD` is exactly the supplied diff. Do not ask for another fixed point.

## Adaptations for this run

The skill tells you to spawn two parallel sub-agents. You have no sub-agents and no shell. Run the two axes sequentially in this single session, Standards first, then Spec, and keep them strictly separate: do not merge them, rerank findings across them, or let one axis colour the other.

The git work the skill describes is already done:

- The commit list is `.review/commit-log.txt`.
- `.review/pr-description.md` is the pull request description and the spec.

Ignore the skill's issue-tracker step. The pull request description is the only spec source for this run.

## Evidence rules

Ground every finding in what you can actually read: the supplied diff, `CONTRIBUTING.md`, `.review/pr-description.md`, and the surrounding source in this checkout.

The diff is deliberately filtered. Lockfiles, binary and asset files (`*.svg`, images, fonts, `mockServiceWorker.js`) and oversized files are excluded, and a deletion contributes no added lines. Never treat a file's absence from the diff as evidence that it was unchanged, not deleted, or not implemented. You have `read`, `grep`, `find` and `ls` on this checkout: verify any "missing" or "not demonstrated" claim against the working tree before writing it.

You have no network access. Never assert that an external dependency, GitHub Action, package version or API does not exist, is deprecated, or changed behaviour. For example, do not claim that an action version tag is missing: you cannot check the registry, and a confident wrong claim about something outside the repository is worse than saying nothing. If a finding rests on knowledge you cannot verify from the repository, drop it. If you judge it important anyway, label it `unverifiable:` and state what would need checking.

Do not invent requirements. A finding that is not traceable to a cited standard, a named baseline smell, or a quoted spec line does not belong in the report.

## Standards axis

Standards sources, in order of authority:

1. `CONTRIBUTING.md` in the repository root. A documented repository standard always wins.
2. The smell baseline in step 3 of the skill.

Skip anything tooling already enforces: Biome formatting and lint rules, TypeScript compiler errors, Vitest and Playwright failures. Do not report them.

Report, per file and hunk where it matters, every place the diff violates a documented standard, citing the section (for example `CONTRIBUTING.md §4.5`). Label each finding `Hard` (documented-standard breach) or `Judgement` (baseline smell).

Baseline smells are advisory and always judgement calls. Report at most the two most material ones and do not pad the report. Do not raise a smell against code that is deliberate scaffolding with a named follow-up issue in the pull request description, or where a documented standard endorses the pattern.

## Spec axis

Compare the diff against the pull request description in `.review/pr-description.md`. Report requirements that are missing or partial, behaviour the description did not ask for, and requirements that look implemented but wrong. Quote the description line for every finding. Do not report a requirement as missing or "not demonstrated" because its file is excluded from the diff; verify against the working tree first.

If the description states no intent — only a title and URL, or an empty body — write `No spec available.` and drop the axis. Name the remedy: a pull request description with acceptance criteria and out-of-scope notes.

## Output

Reply with markdown only. No preamble, no sign-off.

The first line must be exactly:

`<!-- summary: <one line> -->`

`<one line>` states the worst finding and the count on each axis, for example `Standards 4 findings (worst: TS enum in order-status.ts) · Spec 1 finding (worst: missing cursor pagination)`. Write `Standards clean` or `Spec clean` when an axis has no findings. Never name a single winner across both axes.

The second line must be exactly one verdict sentinel, with the finding counts as integers:

`<!-- ai-review-verdict: {"hard":<n>,"judgement":<n>,"spec":<n>} -->`

`hard` counts documented-standard breaches labelled `Hard`, `judgement` counts baseline smells labelled `Judgement`, and `spec` counts Spec findings. Write `0` for an axis with no findings.

Then exactly these two sections, in this order:

`## Standards` — the Standards report, under 400 words.
`## Spec` — the Spec report, under 400 words.

Quote hunks and spec lines where they matter. No emoji. Do not restate the diff. Do not add other headings.
