## Axis: Spec

Does the diff faithfully implement what the pull request description asked for?

Compare the diff against the pull request description supplied with this prompt. Report requirements that are missing or partial, behaviour the description did not ask for, and requirements that look implemented but wrong. Quote the description line for every finding.

Do not report a requirement as missing or "not demonstrated" because its file is excluded from the diff. Do not report a fixture, mock or stub that the description declares simulated.

If the description states no intent — only a title and URL, or an empty body — write `No spec available.` under the heading, set `specPresent` to `false` and `spec` to `0`, and add no findings. Name the remedy: a pull request description with acceptance criteria and out-of-scope notes.

Line 2 must be exactly one verdict sentinel:

`<!-- ai-review-verdict: {"spec":<n>,"specPresent":<true|false>} -->`

`spec` counts findings as an integer; `specPresent` is `true` when the description states intent (acceptance criteria, requirements or an out-of-scope list) and `false` when it does not.

Then exactly this section:

`## Spec` — the report, under 400 words. If there is no spec, write `No spec available.` under the heading.

Quote description lines where they matter. Do not restate the diff.
