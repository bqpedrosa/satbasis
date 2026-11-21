# An oracle either runs or is withdrawn in writing

Run 244's retro found three rules this repository states and does not run, and a
pattern behind them: **a rule whose check is absent reads exactly like a rule
that passes.** `pnpm verify` printed `PASS lint` beside "Found 3 warnings";
`CONTRIBUTING.md` §3.2 named `pnpm security` as the local equivalent of the
weekly pass and no command ran it; §8.4 set a threshold for a repeated arrange
block while the check that polices §4.11 skips every path that rule governs.
Each was carried rather than decided, and two runs recorded the first as debt.

The three are decided here, one adopted and two withdrawn in writing. What
withdrawal costs is stated in each case: a withdrawn rule keeps its oracle, and
the oracle is no longer a script, so the section that states the rule now names
what reads it and what it cannot see.

## Decision

**Lint fails on a warning.** `pnpm lint` runs `biome check --error-on-warnings .`
(§9.1). The three warnings the tree carried are cleared rather than accepted —
the fixable arrow in `formatters.test.ts`'s spy, the unused `request` in the
chain-transaction mock carried since run 243's J2, and one literal template
string that is `check-constants`' own input, which keeps a `biome-ignore` naming
why. A warning a change introduces is fixed in the change or suppressed on the
line with a reason. A vendored rule conflict is settled by a `biome.json`
override for that path, never by removing the flag.

**`pnpm security` is withdrawn from `pnpm verify` in writing.** The oracle is
`.github/workflows/security.yml`, weekly on the default branch and on dispatch
([0003](0003-consolidated-pull-request-checks.md)). §3.2 now says so in as many
words, names a person as the runner and the occasions — before a release, and on
any change to `pnpm-lock.yaml` or `.semgrep/rules/` — and gives the three
reasons: semgrep and gitleaks are binaries the harness does not guarantee, and a
gate that cannot start is a gate people learn to skip; gitleaks reads the entire
history, so its cost grows with the repository and not with the diff; and the
audit answers to the registry, not to the diff.

That last reason is not hypothetical. On `51f8d64` the audit exits 1 with 8
advisories, 6 high and 2 critical, both critical in `next` ≤16.4.0. Adding it to
`verify` would have turned every branch red for a reason no branch caused, which
is how a gate gets bypassed. The advisories are [#258](https://github.com/bqpedrosa/zk-sats/issues/258)
instead, and withdrawing the rule is what made filing them part of the decision
rather than a thing to do later.

**The duplication carve-out is kept, and §8.4 names `review` as the oracle for a
test file.** The alternative was extending `check-duplication` to test paths, and
it does not do the job it was asked to. With the exclusion removed the check
finds **127 blocks against a budget already spent at 16** — about 96 of them
test arrange blocks the rule deliberately allows — and its eight-line floor sits
above the repetitions run 244's three hard findings actually were (four lines,
three times; a four-time narrowing; re-declared helpers). The extended check
would have caught **none** of them. The review caught all three, and what it ran
out of was budget, not sight.

So §8.4 states the oracle, defines one repetition as four or more consecutive
lines after whitespace is normalised, keeps the three-or-more threshold, and
binds it to the test lines a change touches rather than to the tree's arrange
blocks. `check-duplication`'s comment claimed mutation policed tests, which is
not what mutation measures; it names §8.4 and `review` now, and its tests pin the
carve-out for specs, mocks and fixtures as well as tests, pin that a four-line
guard a third time in one test file passes, and pin that a copy repeated inside a
single production file still fails.

## Consequences

- A rule that cannot be run is withdrawn where it is stated, in the same change
  that finds it. The three rules now name oracles that can see the paths they
  govern: a command, a workflow, or `review` with a stated threshold.
- **The withdrawn halves are a person's or a setting's, and this record does not
  claim a gate is firing.** On 2026-10-25 every workflow in this repository but
  Dependabot updates reads `disabled_manually` in the repository's workflow
  state, `security.yml` and `ci.yml` included — the same state
  [0010](0010-the-loop-runs-no-mutation.md) records for the mutation workflows.
  Until a maintainer enables it, the reader of `pnpm security` is the person who
  runs the command, and `gh workflow enable security.yml` is a settings change,
  not a code change. §3.2 says this rather than leaving a green reading implied.
- A test file's repetition has no mechanical check and no budget, so a review is
  the only thing that fails one. That is the price of keeping the carve-out, and
  the rule is now specific enough to be applied: the finding is a repeated block
  of four or more lines, in the test lines the change touches, with the helper
  due in that change.
- `MAX_BLOCKS` stays at 16. Widening the check to a path it never read would have
  re-baselined the ratchet upward, and a ratchet that moves up when the check gets
  wider is a licence with a lower bound.
- Reversal: if a review passes a repeated arrange block twice more, the next
  attempt is a check with a test-scoped floor and a test-scoped budget, which is
  the alternative rejected here for its churn and not for its idea. If the audit
  or the history scan becomes cheap enough to gate, the weekly pass moves back
  into `verify` and this record is superseded.
