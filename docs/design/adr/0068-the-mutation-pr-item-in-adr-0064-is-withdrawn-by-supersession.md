# ADR-0068: The `mutation-pr` item in ADR-0064 is withdrawn by supersession

- Status: Accepted
- Date: 2026-11-22
- Issues: #458
- Reads: `docs/design/adr/README.md` (the append-only rule, and §Consequences as
  the place that names evidence a reader can open),
  [ADR-0015](../../agents/adr/0015-the-gate-reads-coverage-of-the-changed-lines.md)
  (the record that withdrew `mutation-pr`, and the wording this one defers to),
  ADR-0063 and ADR-0066 (the corrective shape this record copies),
  ADR-0064 (the record whose one item gives way),
  [ADR-0003](../../agents/adr/0003-consolidated-pull-request-checks.md) (the
  record whose sentence ADR-0064 carries and ADR-0015 withdrew) and
  `docs/agents/test-strategy.md` (the tree's other place that already states the
  withdrawal)
- Supersedes: one item of ADR-0064's `Supersedes:` paragraph, quoted here because
  what this record replaces is a clause of a list and not the record that carries
  it. Nothing in ADR-0064, ADR-0003 or ADR-0015 is edited, and no rule any of
  them states moves.

  ADR-0064
  (`docs/design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md:27-29`):

  > The rest of ADR-0003 stands as written — the consolidation of the four jobs,
  > the local equivalents of the deleted guard workflows, the weekly mutation and
  > security passes, and `mutation-pr`.

  That final item is displaced by §Decision. The three items before it stand
  exactly as ADR-0064 wrote them — the consolidation of the four jobs, the local
  equivalents of the deleted guard workflows, and the weekly mutation and
  security passes — and ADR-0063 §Supersedes and ADR-0066 §Supersedes are the
  shape this scoping copies: a clause is quoted, the part of it that gives way is
  named, and the part that stands is said to stand. Superseding ADR-0064 whole
  would take the trunk guard, the two event gates and the pre-push message check
  with it, and none of them is overtaken by anything here.

## Context

ADR-0064 was accepted eight days after
[ADR-0015](../../agents/adr/0015-the-gate-reads-coverage-of-the-changed-lines.md)
had already withdrawn the sentence it was preserving. ADR-0015 §"What this
withdraws, in writing"
(`docs/agents/adr/0015-the-gate-reads-coverage-of-the-changed-lines.md:139-147`)
says so in as many words:

> `mutation-pr-<package>` no longer gates a pull request.
> `.github/workflows/mutation-pr-{run,core,api,web}.yml` and the three
> `.github/scripts` files only they used (`select-changed-mutation-files.mjs`,
> `check-mutation-no-coverage.mjs`, `report-pr-mutants.mjs`) are deleted, and the
> pin `scripts/mutation-evidence.test.mjs` held over the caller files goes with
> them. [0003](0003-consolidated-pull-request-checks.md)'s `mutation-pr` sentence
> is withdrawn here; 0003 is not edited.

ADR-0064's `Supersedes:` paragraph reaches back to ADR-0003 to record what its own
change left standing, lists four items, and ends on the one ADR-0015 had already
taken away. A reader who opens the newer record is therefore told that
`mutation-pr` still runs on pull requests touching `packages/core` when no such
workflow exists in the tree, and the record that withdrew it states the withdrawal
in the words quoted below.

The design log is append-only (`docs/design/adr/README.md:3-5`): "An ADR is not
edited after it is accepted; a later decision supersedes it with a new ADR that
names it." The agents log states the same rule in its sharpest form
(`docs/agents/adr/README.md:5-8`): "A stale sentence inside an accepted record is
not a reason to edit it — that is what the superseding record is for." So the
correction is not a sentence changed in ADR-0064; it is this record, which quotes
the item and says which way it went. ADR-0043, 0048, 0051, 0052, 0053, 0055,
0056, 0060, 0062, 0063 and 0066 are the log's own precedents for exactly this
repair, and the newest two (0063, 0066) correct a clause of a record written days
earlier, which is this case.

The design index does not annotate a superseded row: ADR-0040's row carries no
pointer to ADR-0050–0053 and ADR-0059's carries none to ADR-0066, while the
*agents* index annotates its ADR-0003 row ("— superseded by 0064 for its
push-trigger consequence"). This record keeps the convention of the log it edits —
ADR-0064's row keeps its bytes, and this record's row is what a reader follows.

## Decision

`mutation-pr` no longer gates a pull request, and the item of ADR-0064's
`Supersedes:` paragraph that still lists it among what stands is the one this
record displaces. The item was withdrawn by
[ADR-0015](../../agents/adr/0015-the-gate-reads-coverage-of-the-changed-lines.md),
which deleted `.github/workflows/mutation-pr-{run,core,api,web}.yml` and the
three `.github/scripts` files only they used
(`select-changed-mutation-files.mjs`, `check-mutation-no-coverage.mjs`,
`report-pr-mutants.mjs`) together with the pin `scripts/mutation-evidence.test.mjs`
held over the caller files. What replaced the per-change gate, and what remains of
mutation as an oracle, is ADR-0015's decision and keeps its home there: the
coverage-of-the-changed-lines gate in `scripts/factory-verify.sh`, each package's
`thresholds.break`, `node scripts/mutation-changed.mjs` on demand and the weekly
`mutation.yml`. This record decides only which item of ADR-0064 gives way, and
restates none of ADR-0015.

The three items beside it stand: the consolidation of the four jobs, the local
equivalents of the deleted guard workflows, and the weekly mutation and security
passes. ADR-0064's §Decision, its §Context and the rest of its `Supersedes:`
paragraph are untouched.

## Consequences

- **The withdrawn item and the record that withdraws it are printed from a fresh
  checkout.** `sed -n '27,29p'
  docs/design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md`
  prints the quotation in this record's header, and `grep -c mutation-pr` over the
  same file prints `1` — one occurrence, the item quoted above, and none beside
  it. `sed -n '139,147p'
  docs/agents/adr/0015-the-gate-reads-coverage-of-the-changed-lines.md` prints the
  withdrawal, ending "0003 is not edited".
- **The workflows and scripts it names are absent from the tree, and the tree's
  own listing says so.** `git ls-tree --name-only HEAD .github/workflows/` prints
  exactly `ci.yml`, `mutation.yml` and `security.yml`, so no `mutation-pr-*`
  workflow exists on the default branch; `ls .github/scripts/` prints exactly
  `check-mutation-controls.mjs` and `check-oracle-guard.mjs`, none of the three
  files ADR-0015 says were deleted. `gh workflow list --all` lists `CI`,
  `Mutation`, `Security` and `Dependabot Updates` — no `mutation-pr-*` workflow
  among them — as this record is written.
- **No accepted record is edited.** `sed -n '10p'
  docs/agents/adr/0003-consolidated-pull-request-checks.md` still prints "`mutation-pr`
  still runs on pull requests that touch `packages/core` …", which is the sentence
  ADR-0015 withdrew and left in place; `git diff --numstat --
  docs/design/adr/0064-*.md docs/agents/adr/0003-*.md docs/agents/adr/0015-*.md`
  prints nothing, and `grep -n 0068 docs/design/adr/README.md` prints the one row
  this change adds. Nothing here writes a row, so `docs/design/schema-versions.md`
  is untouched (ADR-0019).
- **The index row is where a reader searching the withdrawn word lands, and the
  two logs' indexes are shown to differ.** `sed -n '56p;75p'
  docs/design/adr/README.md` prints ADR-0040's and ADR-0059's rows, each ending on
  its decision with no superseded-by pointer, and `sed -n '80p'` prints ADR-0064's
  row the same way; `grep -i 'superseded by' docs/design/adr/README.md` prints
  nothing, while `grep -in 'superseded by' docs/agents/adr/README.md` prints four
  rows, ADR-0003's among them at `:19` carrying "— superseded by [0064]…". The row
  this change appends names `mutation-pr`, ADR-0064 and ADR-0015, which are the
  words ADR-0064's item is searched by, and `grep -n 0068
  docs/design/adr/README.md` prints it at `:84`.
- **No case holds these sentences, stated so this record claims none does.** No
  test reads either ADR, and `pnpm lint` does not process Markdown, so this
  correction is held by the commands and paths above and by a reader opening them.
  A fresh checkout carries them: `node scripts/coverage-changed.mjs` prints
  nothing and exits `0` on this tree, because the paths it judges are the `src`
  roots `scripts/lib/mutation-packages.json` names and this change touches none of
  them; its own header states that a run which judged nothing prints no line, so
  `bash scripts/factory-verify.sh` prints no `coverage-changed` line for this
  change.
- **A reader who opens ADR-0064 still finds what was decided on 2026-11-20.** Its
  four-item list still reads as it was accepted, and this record is where the list
  member that was overtaken is followed from — the trade the append-only rule
  takes, and the reason `docs/agents/test-strategy.md` keeps the newer statement.

## Non-goals

- **Editing ADR-0064, ADR-0003 or ADR-0015, or renumbering the index.** The log is
  append-only; the correction is this record, and ADR-0015's "0003 is not edited"
  is deliberate.
- **Superseding ADR-0064 whole.** The trunk guard, the two event gates and the
  pre-push message check are that record's and stand.
- **Deciding whether a per-change mutation gate should return.** ADR-0015 withdrew
  it with its measurements, and restoring one is a new decision with its own
  record.
- **Restating ADR-0015's replacement gate.** The changed-lines coverage rule,
  `thresholds.break` and the weekly survivor report are stated there and keep that
  home.
- **Editing `docs/agents/test-strategy.md`, `CONTRIBUTING.md`, a workflow or a
  script.** `docs/agents/test-strategy.md:42` already states the withdrawal, so
  the gap this record repairs is the design log's alone.
