# Factory lessons

Durable lessons the dark factory records after a finished run, newest last.
Every agent stage is handed this file, so a lesson here changes the next run.

A lesson names the check, the path or the standard it changes — not the change
the run made. The engine's retro step appends to this file and leaves the
change uncommitted, for a person to review and commit.

- Start a factory run from a feature branch, never `master`: the engine
  commits `HEAD`, pushes it and opens the draft against `factory.toml`'s
  `baseBranch`, so a run on that branch fails `pr:draft` on every attempt
  (run 97) and spends the whole pr budget on a command that cannot succeed.
  Cut the run's branch first; the engine must refuse to start on the base
  branch instead of publishing to it.
- Take the Dexie schema-version allocation from `docs/design/schema-versions.md`
  rather than from this file or from the code: with the allocation only in a
  gitignored run directory, run 96's `gather-context` had to stop for a person to
  be told which number was free, and the register is now its one home.
- A `plan` non-goal names the `docs/design/adr/` path it defers, because
  `protectedPaths` is checked against the change's own diff and a deferral
  touches no file, so nothing else records it: run 96's non-goals were prose,
  both `review` axes logged the stale field lists and the unwritten
  opt-in-persistence ADR as Observations, and `pr` was reached with no record.
  In the factory, have the `review` gate count a deferral with no path as
  `Hard`, so the record does not rest on the plan being read.
- An issue filed to satisfy the deferral rule carries a readiness marker. Run 96
  filed #148, #149 and #150 at 14:13 with the `documentation` label alone — no
  triage label and no `agent:ready` — and committed #148's field-list fix to the
  same branch fifteen minutes later at 14:28, so three issues recorded gaps that
  run was already closing and `triage-labels.md`'s `factory run <n>` starts none
  of them. A generated issue's body must carry the work, its acceptance criteria
  and its out-of-scope, so a maintainer applies `agent:ready` from the body
  alone.
