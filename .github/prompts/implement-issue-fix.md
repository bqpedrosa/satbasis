# Fix the review findings

You already implemented this issue. The review below ran on your change and found findings. Fix them on top of the current state of the branch.

- Address every `Hard` finding and every `Spec` finding. For a standards finding, the fix is whatever the cited section requires; for a spec finding, the requirement the description stated and the code did not meet.
- Do not regress an oracle that already passes. Re-run and keep green: `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`, and the changed-files mutation run for whichever package the change touches (`stryker.pull-request.config.json`) or `pnpm --filter @zk-sats/web test:integration` for a web change.
- Stay in scope. The same protected paths apply: do not touch `.github/`, `scripts/`, `.agents/`, `AGENTS.md`, `CONTRIBUTING.md`, `biome.json`, any `stryker*.config.json`, any `vitest*.config.*`, or `docs/design/adr/`. If the only fix is in one of these paths, do not attempt it: write the finding, the path and the required change to `$RUNNER_TEMP/agent/blocked.txt` and stop.
- Update `$RUNNER_TEMP/agent/pr-body.md` if the acceptance criteria changed, and `$RUNNER_TEMP/agent/commit-message.txt` if the change's nature changed.
- Do not commit, push or open the pull request; the workflow does.

If a finding is wrong, or cannot be fixed without contradicting the design context, write the reason to `$RUNNER_TEMP/agent/blocked.txt` and stop. An ADR cannot override `CONTRIBUTING.md`, so a standards finding that cites it needs a maintainer to amend the standard, not a new decision record.
