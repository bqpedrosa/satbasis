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
- Record the Dexie schema-version and migration policy spec #90 user story 24
  requires in a tracked document (`docs/design/` or an ADR): the append-only
  allocation is v1 events + deposits, v2 sources, v3 `strike-keys`, v4 price
  cache (#101), and spec #90's own "version 2 adds the price cache" line is
  stale. Run 96's `gather-context` only learned v3 was already claimed from the
  gitignored `.factory/runs/95/feedback.md` and had to stop for a person; one
  durable source removes the double-booking.
- Enforce `AGENTS.md`'s "a deferred gap is an ADR or a GitHub issue, never an
  observation": run 96's `plan` non-goals were prose and both `review` axes
  logged the stale field lists and the unwritten opt-in-persistence ADR as
  Observations, so `pr` was reached with no record. In the factory, make
  `plan`/`implement` name the issue number or `docs/design/adr/` path for every
  non-goal, or have the `review` gate count a deferral with no reference as
  `Hard`.
