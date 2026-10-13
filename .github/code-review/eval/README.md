# AI review eval fixtures

Self-contained regression cases for the AI reviewer. Each subdirectory is one case and commits its own inputs, so the eval needs no live pull request and no fixture branch:

- `diff.patch` — the exact reviewable input, generated once by `build-review-diff.sh`.
- `commit-log.txt` — the commit list for that diff.
- `pr-description.md` — the spec the Spec axis is judged against.
- `expected-findings.json` — the findings that must appear and the count bounds.
- `fixture.env` — `CASE_NAME` only, used to name the archived report.

`dirty/` is a deliberately flawed change; it asserts recall through `minHard`/`minSpec`.
`clean/` is a change with nothing wrong; it asserts precision through `maxHard`/`maxSpec`.
`adr-merge/` asserts that the Standards axis reads the architecture decision records: the pull request description is silent on the rule, so only `ADR-0014` can catch the defect. Its `standards` entry names the ADR the report has to cite.

Run both locally:

```bash
DEEPSEEK_API_KEY=<key> bash .github/scripts/eval-review.sh
```

No branch or commit is referenced at run time, so nothing here can be garbage-collected. To refresh a case's `diff.patch` after reseeding it, regenerate from the source commits and copy it back in:

```bash
mkdir -p /tmp/fx
OUT_DIR=/tmp/fx BASE_SHA=<base> HEAD_SHA=<head> bash .github/scripts/build-review-diff.sh
cp /tmp/fx/diff.patch /tmp/fx/commit-log.txt .github/code-review/eval/<case>/
```
