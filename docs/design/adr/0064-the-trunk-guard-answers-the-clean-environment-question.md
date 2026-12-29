# ADR-0064: The trunk guard answers the clean-environment question and nothing else

- Corrected: #774 — the pnpm pin is stated without a version
- Status: Accepted
- Date: 2026-11-20
- Issues: #454
- Reads: `.github/workflows/ci.yml` (the `guard` job and the two event gates),
  `.github/actions/setup/action.yml` (the frozen-lockfile install the guard
  repeats), `scripts/factory-verify.sh` (where the build becomes a gate),
  `.githooks/pre-push` (the local gate, and the message check it gains),
  `scripts/check-pull-request.mjs` and `factory.toml`'s `[commands]` table (the
  criteria check and what the engine hands it), `CONTRIBUTING.md` §3 and §8.5,
  [ADR-0003](../../agents/adr/0003-consolidated-pull-request-checks.md) (the
  record whose push-trigger consequence this one supersedes) and the factory's
  [ADR-0218](https://github.com/bqpedrosa/dark-factory/blob/main/docs/adr/0218-a-landing-is-three-acts-and-a-red-guard-is-repaired-by-the-run-that-landed.md)
  (which makes a red guard the landing run's repair)
- Supersedes: [ADR-0003](../../agents/adr/0003-consolidated-pull-request-checks.md)
  §Consequences' push-trigger sentence and the consequence it draws, quoted here
  because what this record replaces is a clause. ADR-0003 is not edited.

  "The weekly passes are the only thing covering the default branch, and `ci.yml`
  no longer runs on a push to master, so a broken merge is found by the next pull
  request rather than immediately."

  Its replacement is §Decision 1: `ci.yml` runs on a push to master again, as one
  guard job that asks the clean-environment question, so a broken merge is found
  by that job on the commit that landed it, and repaired by the run that landed
  it (§Consequences). The rest of ADR-0003 stands as written — the consolidation
  of the four jobs, the local equivalents of the deleted guard workflows, the
  weekly mutation and security passes, and `mutation-pr`.

## Context

`ci.yml` runs on every pull request and answers, in two jobs, everything the
delivery machine has already answered. From `gh run view 44737434428 --json jobs`
(a successful run, the shape every green one has):

| Step | Time | New information? |
| --- | --- | --- |
| `Checks` / Setup workspace (`pnpm install --frozen-lockfile`) | 15 s | **yes — a clean install** |
| `Checks` / Verify (`lint` + `typecheck` + `pnpm test:unit`) | **178 s** | no — the run's verify ran the same commands |
| `Checks` / Build (`tsc --noEmit` ×2 + `next build`) | 25 s | yes, until the build joins verify |
| `Integration` / Setup + Playwright browsers | 54 s | only in order to re-run Playwright |
| `Integration` / Run Playwright | **175 s** | no — `apps/web`'s `test:integration` is `playwright test`, the same suite `scripts/factory-verify.sh` runs |

**353 of 471 seconds — 75% — repeat what the run already ran.** The environment
delta is narrower than it looks: `.github/actions/setup` pins Node 24, the
delivery host runs v24.19.0, and pnpm is pinned by `packageManager` on both.

And it has caught nothing. Read with `gh run list --workflow=ci.yml --limit 200`
over the 103 runs created on or after 2026-10-15: 88 `success`, 7 `skipped`, 1
`cancelled` and **7 `failure`, every one of them on a `dependabot/**` branch and
none on a delivery's**; the 48 runs on a delivery's own branch in that window all
succeeded. The ticket read the same query when it was written and reported
101 runs, 7 failures, all `dependabot/**` and none on a factory delivery — 0 of
91 — and the two runs that have landed since move the reading to 0 of 79
non-dependabot runs. The number a later path change re-takes is the one its own
query prints, not this sentence's.

What a delivery cannot answer for itself is exactly one thing: whether the tree
installs from the lockfile and builds **on a machine that is not this one**. That
is the only question left, and it is the trunk's.

## Decision

**1. A push to master runs one guard job, and nothing else.** `ci.yml` gains
`push: branches: [master]` and a `guard` job gated to it: checkout, the existing
`.github/actions/setup` composite action (which installs with
`--frozen-lockfile`), and `pnpm build`. No lint, no typecheck, no unit suite, no
Playwright. The `Checks` and `Integration tests` jobs stay exactly as they are,
gated to `pull_request` — not only to `draft == false` — because a change no run
certified still needs the full gate, and that is the path a bot's or a person's
change takes.

**2. The full suite keeps a home, and no schedule is added.** It runs in the run's
own `pnpm verify` (where it already ran), on a pull request (the two ids), and in
the weekly `mutation.yml` and `security.yml` passes. `ci.yml` gains no `schedule`
key; `mutation.yml` and `security.yml` are untouched.

**3. `pnpm build` joins the run's verify, as its own gate.** `pnpm verify` is
`lint`, `typecheck`, `test:unit` and now `build`; `scripts/factory-verify.sh`
prints `PASS build` / `FAIL build` beside `PASS lint` / `PASS typecheck`, with the
gate names and the coverage gate's ordering unchanged. The reason is the ordering
of the two readers: after this record the guard is the only place a build failure
would be caught after the fact, so the run's own verify has to catch it first, for
one attempt instead of a repair round. The build is 25 s warm in the reading
above, so it sits after lint and typecheck and before the unit suite, where a
type-level break has already stopped the run.

**4. A pull request's Build step stays, redundant and cached.** With `pnpm build`
inside `pnpm verify`, the `Checks` job's own `Build` step is a turbo cache hit of
about two seconds. It is kept because this record's item 1 says that job's steps
are untouched, and the ticket chose "untouched" over a two-second saving. A reader
who finds it should read it as that decision, not as drift.

**5. The criteria a source-touching change owes are the ticket's.**
`scripts/check-pull-request.mjs` reads the composed landing description and the
ticket instead of `gh pr view`: in a run it reads `.factory/runs/<id>/`, which
holds the published description (`pr-body.md`), the subject the landing's commit
carries (`pr-title.txt`), the diff the review judged (`diff.patch`) and the
ticket's number (`change.md`, written from `commands.change`), and it reads that
ticket's body with `gh issue view`. The ticket is where the criteria must be
because the review's Spec axis is judged against `factory.toml`'s
`commands.change`, which is `gh issue view {ticket}`: criteria that live only in
the description are criteria the review never reads. A run that names no ticket —
an adopted pull request — falls back to its description, and the pull-request
path keeps `gh pr view` as it is.

This is what `factory.toml`'s `validate` command changes for, and the change is
part of this decision rather than an addition to it: `commands.validate` was
`pnpm check:commits && pnpm check:pr`, and with no pull request to read that
command refuses every landing. It becomes `pnpm check:pr --run {id}`, `{id}` being
the run whose record the check reads (factory ADR-0141).

**6. `CONTRIBUTING.md` states the two landings.** §3 names a run's delivery and a
pull request, and which of §3.1–§3.3 binds which; §3.1 moves the
acceptance-criteria rule to the ticket; §3.2 says `pnpm verify` includes the
build and that the pre-push hook checks messages too; §3.3 says what merging means
for a landing that has no pull request, and leaves the review and
finding-disposal rules as they are written; §8.5's traceability bullet moves with
§3.1.

**7. `.githooks/pre-push` checks the messages of the commits it publishes.**
Beside `pnpm verify` it runs `pnpm check:commits` against the range git hands it —
`<remote sha>..<local sha>` — because the hook is the only thing an unprompted
`git push origin master` meets, and no workflow reads a commit message any more.
A branch the remote does not have arrives with an all-zero remote sha, and the
commits it publishes are the ones it adds over the base this repository lands on,
so that case checks `origin/master..<local sha>`; checking the whole ref instead
would re-judge history nobody is pushing, and this repository's first commit
predates the convention. The hook keeps its existing rules and messages about a
dirty tree and a ref that is not `HEAD`, and keeps `--no-verify` as the deliberate
bypass.

## Considered alternatives

- **Leave `ci.yml` off the push entirely.** What ADR-0003 decided, and it is
  cheaper. It is also the design that lets a Linux-only failure sit on the trunk
  until the next pull request — the risk this record names below rather than
  hides.
- **Put the whole of `pnpm verify` in the guard.** The retreat, not the design:
  it costs ~264 s per landing against a build's ~25 s warm, to answer a question
  the delivery machine answered minutes earlier. §Consequences names it as the
  move to make if the narrow guard ever lets a failure through.
- **Keep the criteria on the description and have the review read the
  description.** The review is already handed the description; what it is judged
  against for a run is `commands.change`, and a checker that reads a different
  document than the review reads is the false green this decision removes — the
  shape #454's own test pins.
- **Cancel an in-progress guard as well.** A cancelled guard leaves that commit's
  verdict unrecorded and nothing follows it on the same sha, so the record a
  repair is composed from never exists. The concurrency setting is therefore per
  event: a pull request's run cancels, a guard's does not.
- **Give the guard a schedule, or a second job for the integration suite.** The
  ticket adds no schedule, and Playwright is the suite the run already ran; the
  weekly passes remain the only timed readers.

## Consequences

- **The guard costs 78 seconds per landing.** Measured on run `44797320716`, the
  guard on `0741157`, the commit that landed this record, as
  `gh run view 44797320716 --json jobs` prints it: the job took 73 s — checkout
  2 s, the setup action's frozen-lockfile install 16 s, `pnpm build` 40 s, and the
  10 s Post Setup — and the run 78 s end to end. `Checks` and `Integration tests`
  were skipped, so 78 seconds is the whole of what a landing now re-checks where
  it re-checked 471. The ticket's ≈60 s estimate, taken from a warm Turbo cache,
  was low by about a third: a push to `master` has no earlier job on its sha, so
  its cache restore is weaker than a pull request's. The first push is one
  sample, warm by this repository's standard and cold by nothing.
- **The named risk is accepted: a failure only Linux produces now lands.** An
  import whose case differs from its filename, a CRLF dependency, a native module
  — that is the whole of the class. It is repaired on the trunk by the run that
  landed it (factory ADR-0218) instead of never landing. The retreat, if it ever
  bites, is `pnpm verify` in the guard instead of only `pnpm build`: one line of
  workflow and roughly 264 s per landing.
- **A build failure is a red trunk, and the run catches it first.** `PASS build` /
  `FAIL build` is a signature the engine counts like any other, so three attempts
  that fail to build stop the run and call the approach unsound rather than
  landing and repairing.
- **A landing is refused unless its ticket states the criteria.** The check reads
  the ticket, so a run whose ticket states no `- [ ]` criteria fails `validate`,
  and the repair is a ticket edit rather than a description edit. That is the
  trade for the review and the checker reading the same document.
- **The pre-push hook costs seconds and blocks a push.** `pnpm check:commits` runs
  before `pnpm verify`, so a malformed subject is refused before four minutes are
  spent. It reads the pushed range, so a rebase that rewrites a merged commit is
  checked as the commit it now is.
- **Actions minutes per landing fall by roughly 75%**, and the guard adds one job.
  The saving is not the point — the truncation of what a landing re-checks is —
  but it is the number that made the account stop running jobs under ADR-0003.
