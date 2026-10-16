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
