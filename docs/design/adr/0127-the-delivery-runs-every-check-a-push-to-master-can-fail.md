# ADR-0127: The delivery runs every check a push to master can fail

- Corrected: #799 — the private observe plugin dependency is removed from the
  manifests (commit e52da94dd2246056a5d5b758d076a5a018975a06)
- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-21
- Issues: #745
- Reads: ADR-0064 (the trunk guard and the clean-environment question), ADR-0125
  (publication on every master push and the smoke probes' place), ADR-0126 (the
  credential-free container build gated before landing), dark-factory ADR-0074
  and ADR-0217 (each project owns the split between its delivery gate and its
  CI), `.github/workflows/ci.yml`, `scripts/factory-verify.sh`,
  `scripts/image-smoke.sh`, `factory.toml` (the `commands.verify` path and the
  protected paths), and `docs/agents/triage-labels.md` (the `ready-for-human`
  route)

## Context

Run 736 landed `0b84127` on `master`. Its delivery gate (`pnpm verify`) and the
trunk `guard` were green, but the master CI workflow failed in the push-only
`Publish image` job because the Docker build could not fetch the private
observe plugin git dependency. The concrete repair landed as #740 in
ADR-0126: the container image build is credential-free and a `container` gate
in `scripts/factory-verify.sh` runs `docker build` after `build`.

That failure exposed the general shape #745 records. A check that exists only on
a `push` to `master` can be the first place a change is tested, after the commit
has already landed. ADR-0064 puts only the clean-environment `guard` on `push`
to `master` and leaves the rest of the suite to the delivery's verified gate and
to pull requests; ADR-0125 adds the post-guard `publish` job; ADR-0126 gates the
container build before landing but records only that container-path
application. dark-factory ADR-0074 and ADR-0217 leave the CI/delivery split to
each project, so the general rule belongs in this repository's log.

## Decision

1. **The guard keeps its role.** The `guard` job on `push` to `master` remains
   the one question a delivery cannot answer: whether the tree installs from the
   lockfile and builds on a clean environment (ADR-0064). No other
   clean-environment question is added to it.
2. **Every other change-dependent check a push to `master` can fail runs before
   landing.** Its change-dependent part must be covered by the delivery's own
   gate (`pnpm verify` / `scripts/factory-verify.sh`) or another explicit
   pre-landing command the landing executes. A job existing only on `master`
   push must not be the first place a check introduced by a change executes.
3. **PR-only jobs are not a pre-landing gate for factory deliveries**, because
   factory deliveries land directly to `master` without a pull request. They may
   continue to serve human pull requests.
4. **A new master-push job arrives with its pre-landing gate in the same
   change.** If the delivery host cannot run that gate, the project must provide
   a pre-landing way to run it or leave the job out of master CI until it
   exists.
5. **For the image publish path**, the change-dependent check is the container
   image build, already gated by ADR-0126's `container` gate in
   `scripts/factory-verify.sh`; the smoke probes stay in `scripts/image-smoke.sh`
   on pull requests and outside `pnpm verify`. GHCR push, tag pruning, and
   external registry or network failures remain release/runtime acts after
   landing and are outside this rule.
6. **The rule's oracle is review against this record**, plus any mechanical
   check a later change introduces — if one is introduced, its acceptance
   criterion names the test that decides it. External registry/network failures
   and post-landing push/prune acts are outside the pre-landing rule.
7. **Scope is zk-sats, not the engine.** dark-factory ADR-0074 and ADR-0217 keep
   project ownership of the CI/delivery split; an engine-wide guarantee is a
   separate dark-factory ADR and out of scope here.

## Supersedes

This record supersedes no clause of an accepted record. It generalizes ADR-0126
to every change-dependent check a push to `master` can fail without changing
ADR-0126's container-path application: the container build remains gated by the
`container` gate, the smoke probes remain a pull-request job in
`scripts/image-smoke.sh` outside `pnpm verify` and `scripts/factory-verify.sh`,
and `pnpm verify` stays Docker-free.

ADR-0126 already superseded ADR-0124's §Consequences and §Non-goals clauses and
ADR-0125's §Decision 1 and §Consequences clauses that kept the container
**build** outside `scripts/factory-verify.sh`; those supersessions stand and are
not repeated or widened here. ADR-0125's publication job shape, tag retention,
pruning and private-package visibility decisions stand, as do its clauses
keeping the smoke probes a pull-request job outside the gates. ADR-0064's guard
role stands. No accepted record is edited.

## Consequences

- **The rule is held by review against this record.** `.github/workflows/ci.yml`,
  `scripts/factory-verify.sh` and `scripts/image-smoke.sh` are the paths a
  reviewer reads to decide whether a master-push check has a pre-landing gate;
  no mechanical check exists until a later change adds one and names its test.
- **ADR-0126 is the first application, not a second rule.** Its `container`
  gate already satisfies item 2 for the image publish path's change-dependent
  check, and its smoke-probe placement already satisfies item 5.
- **The delivery host must be able to run a master-push check before it lands.**
  If the host cannot run it, the project provides a pre-landing way to run it or
  leaves the job out of master CI until it exists.
- **External registry and network failures stay outside the rule.** A GHCR
  outage, a tag-prune API failure or a credential expiry after landing is not a
  change-dependent check a push can fail.
- **No product contract moves.** No code, script, workflow, package file or
  accepted record changes in the delivery that stages this record.

## Non-goals

- Moving GHCR push or tag pruning into the delivery.
- Moving the container smoke probes into `pnpm verify` or
  `scripts/factory-verify.sh`.
- Creating a dark-factory engine-wide gate rule.
- Editing an accepted ADR.
- Removing PR CI jobs for human pull requests.
