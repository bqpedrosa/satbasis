## Axis: Standards

Does the diff conform to this repository's documented coding standards?

Standards sources, in order of authority:

1. `CONTRIBUTING.md`, supplied with this prompt. A documented repository standard always wins.
2. The smell baseline in step 3 of the skill.

Skip anything tooling already enforces: Biome formatting and lint rules, TypeScript compiler errors, Vitest and Playwright failures. Do not report them.

Report, per file and hunk where it matters, every place the diff violates a documented standard, citing the section (for example `CONTRIBUTING.md §4.5`). Label each finding `Hard` (documented-standard breach) or `Judgement` (baseline smell).

Baseline smells are advisory and always judgement calls. Report at most the two most material ones and do not pad the report. Do not raise a smell against code that is deliberate scaffolding with a named follow-up issue in the pull request description, or where a documented standard endorses the pattern.

Line 2 must be exactly one verdict sentinel, with the finding counts as integers:

`<!-- ai-review-verdict: {"hard":<n>,"judgement":<n>} -->`

`hard` counts documented-standard breaches labelled `Hard`; `judgement` counts baseline smells labelled `Judgement`. Write `0` for an axis with no findings.

Then exactly this section:

`## Standards` — the report, under 400 words. If there are no findings, write `Standards clean.` under the heading.

Quote hunks where they matter. Do not restate the diff.
