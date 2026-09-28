# AI review eval fixture

Inputs for `.github/workflows/ai-review-eval.yml`:

- `fixture.env` — the fixture ref and the pinned base/head commits.
- `pr-description.md` — the spec the Spec axis is judged against.
- `expected-findings.json` — the `§` citations and spec findings the reviewer must reproduce.

The eval does not commit the reviewable diff. `eval-review.sh` runs `build-review-diff.sh` against the pinned commits to generate `diff.patch` and `commit-log.txt` at run time, exactly as the production workflow builds them for a real pull request.

To move the pin, pick a new commit and record it:

```bash
git rev-parse <head>
git rev-parse <head>^
# update FIXTURE_HEAD and FIXTURE_BASE in fixture.env
```
