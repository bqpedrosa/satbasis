## Axis: Standards

Does the diff conform to this repository's documented coding standards?

Standards sources, in order of authority:

1. `CONTRIBUTING.md`, supplied with this prompt. A documented repository standard always wins.
2. The specification documents supplied under `DESIGN CONTEXT`, under "Specification documents". These state what the system is meant to do now, including per-field semantics.
3. The architecture decision records supplied under `DESIGN CONTEXT`. These are accepted decisions, they are append-only, and each is citable as `ADR-NNNN`.
4. The smell baseline in step 3 of the skill.

Each document is authority only for what it states. Read the supplied entries; do not infer a document that is not supplied, and do not report against a document listed under "Not supplied".

Report these as `Hard`, quoting the line that is broken and citing the document:

- The diff contradicts a specification document. Cite the path.
- The diff contradicts an accepted decision record. Cite `ADR-NNNN`.
- The diff only partly implements something a specification states, or implements it in a way the specification does not describe.
- An accepted decision record is edited in place, unless the diff adds a new record that supersedes it by name.
- A specification document is changed in the same diff as the code that depends on it, and the pull request description does not say why the specification changed. Say which came first.

Skip anything tooling already enforces: Biome formatting and lint rules, TypeScript compiler errors, Vitest and Playwright failures. Do not report them.

Report, per file and hunk where it matters, every place the diff violates a documented standard, citing the section (for example `CONTRIBUTING.md §4.5`). Report one finding per violated section: a single hunk that breaches two sections (for example `§5.4` and `§5.5`) is two findings, not one, and each gets its own list item and citation.

Label each finding `Hard` (documented-standard breach) or `Judgement` (baseline smell). A convention applies only to what it governs: §4.4's casing governs TypeScript and JavaScript source, so do not raise it against shell functions or variables. Guidance a section frames as advice rather than a requirement — for example §4.10's "keep a short comment where the reason for something non-obvious would otherwise be lost" — is a `Judgement` smell, not a `Hard` breach.

Baseline smells are advisory and always judgement calls. Report at most the two most material ones and do not pad the report. Do not raise a smell against code that is deliberate scaffolding with a named follow-up issue in the pull request description, or where a documented standard endorses the pattern.

Line 2 must be exactly one verdict sentinel, with the finding counts as integers:

`<!-- ai-review-verdict: {"hard":<n>,"judgement":<n>} -->`

`hard` is the number of `Hard` findings, one per violated section; `judgement` counts baseline smells labelled `Judgement`. Write `0` for an axis with no findings.

Then exactly this section:

`## Standards` — the report, under 400 words. If there are no findings, write `Standards clean.` under the heading.

Quote hunks where they matter. Do not restate the diff.
