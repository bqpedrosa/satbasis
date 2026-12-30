# ADR-0130: The image is published by manual dispatch on master

- Corrected: #25 — the self-hosting detail cited at `README.md`
  §Self-hosting now lives in `docs/self-hosting.md`; no decision changes
- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-21
- Issues: #760
- Supersedes: ADR-0125 §Decision 1 ("Trunk publication after the guard, with no
  release-tag ceremony"), whose clause "A `publish` job in
  `.github/workflows/ci.yml` runs only on a `push` to `master`, only after the
  `guard` job succeeds (`needs: guard`), and never on a pull request" is
  replaced by manual `workflow_dispatch` on `master`; ADR-0125 §Consequences's
  clause "The trunk path is held by `.github/workflows/ci.yml`. The `publish`
  job's `needs: guard`, `if: github.event_name == 'push'`, job-scoped
  `packages: write` permission and `KEEP_SHA_TAGS: 10` declare the
  publication"; ADR-0126 §Decision 3's clause "The publication contract from
  ADR-0125 stands: `publish` keeps `needs: guard`, `if: github.event_name ==
  'push'`, job-scoped `packages: write`, GHCR login with `GITHUB_TOKEN`, the
  `:sha-<short-sha>` and `:latest` tags, and the `:sha-*` prune step"; and
  ADR-0127 §Supersedes's clause "ADR-0125's publication job shape, tag
  retention, pruning and private-package visibility decisions stand". Those
  clauses are overtaken only where they place `publish` in
  `.github/workflows/ci.yml` after a master `push` with `needs: guard`; the
  moved publication steps, tags, retention, pruning and package visibility
  decisions stand. ADR-0125 decisions 2–5 and its non-goals stand, and no
  accepted record is edited.
- Reads: ADR-0125 (the publication behaviour this record keeps), ADR-0064 (the
  trunk guard), ADR-0127 (a change-dependent check is not left to a master
  push), `.github/workflows/publish.yml`, `.github/workflows/ci.yml`,
  `docs/self-hosting.md`

## Context

ADR-0125 made `.github/workflows/ci.yml` publish the image after every master
push that passed the guard. While the repository is private, each landing
therefore spends about ten to thirteen minutes of Actions minutes on
publication, roughly ninety percent of the usage on a push path where the guard
itself takes about a minute.

The image is still wanted, just not on every landing. Publishing only when a
person asks keeps `:latest` and the immutable `:sha-*` tags while stopping
automatic publication from consuming the private repository's Actions budget.

## Decision

**The image is published only by a manual `workflow_dispatch` on
`refs/heads/master`; a push to `master` no longer publishes it.**

### A separate manual-dispatch workflow gated to the trunk

`.github/workflows/publish.yml` declares `on: workflow_dispatch` only — no
`push`, `pull_request`, tag or `schedule` trigger — and one `publish` job whose
`if: github.ref == 'refs/heads/master'` skips every other ref, so `:latest` can
only be built from the landed master commit. Publication behaviour is moved
verbatim from `ci.yml`: job-scoped `permissions: contents: read` and
`packages: write`; checkout with `persist-credentials: false`; QEMU and buildx
setup; GHCR login with `GITHUB_TOKEN`; the multi-platform
`linux/amd64,linux/arm64` build of the root `Dockerfile` pushed to
`ghcr.io/bqpedrosa/zk-sats` as `:sha-<short-sha>` (the first seven characters
of `GITHUB_SHA`) and `:latest`; `KEEP_SHA_TAGS: 10`; and the prune step that
keeps `:latest` and the newest ten `:sha-*` versions ordered by creation time.

### CI keeps its push and pull-request gates and loses the publisher

`.github/workflows/ci.yml` keeps its `push` to `master` and `pull_request`
triggers and its `Guard`, `Checks`, `Integration tests` and `Image smoke` jobs
unchanged, adds no `workflow_dispatch`, and drops the `publish` job. Because
the change removes a master-push job rather than adding one, ADR-0127 asks for
no new pre-landing gate; the container build stays under
`scripts/factory-verify.sh`'s `container` gate.

## Supersedes

This record supersedes ADR-0125 §Decision 1 only as to when publication runs:
by manual `workflow_dispatch` on `master` instead of after every master push.
It also overtakes, only where they name the push-triggered `publish` job shape
in `.github/workflows/ci.yml`, ADR-0125 §Consequences's clause on the trunk
path, ADR-0126 §Decision 3's clause keeping that publication contract, and
ADR-0127 §Supersedes's clause that ADR-0125's publication job shape stands.
ADR-0125 decisions 2–5 — immutable `:sha-*` beside moving `:latest`, bounded
ten-tag retention, the private-until-public package and owner visibility flip,
and the README self-hosting quickstart — stand, as do ADR-0125's non-goals, so
no release-tag cut workflow or tag-triggered publication is introduced. No
accepted record is edited.

## Consequences

- **The manual trigger and the trunk gate are held by
  `.github/workflows/publish.yml`.** Its `on:` block names only
  `workflow_dispatch`, its job `if` names `refs/heads/master`, and its job
  carries the moved publication steps, `KEEP_SHA_TAGS: 10` and the prune step.
- **The push path no longer publishes, held by `.github/workflows/ci.yml`.**
  `ci.yml` has no `publish` job and keeps its `push` to `master` and
  `pull_request` triggers and its `Guard`, `Checks`, `Image smoke` and
  `Integration tests` jobs.
- **The self-hosting guide states the manual dispatch.** `docs/self-hosting.md`
  names `gh workflow run publish.yml` / Actions → Publish → Run workflow on
  `master` and keeps the `:sha-<short-sha>`/`:latest` tags, ten-tag retention,
  multi-platform manifest, private-package `read:packages` requirement and the
  owner's one-way visibility flip.
- **No product contract moves.** `Dockerfile`, `compose.yaml`, `apps/`,
  `packages/` and every route, schema, stored shape and backup member are
  untouched.

## Non-goals

- Automating the GHCR package visibility flip.
- A release-tag cut workflow or tag-triggered publication.
- Publishing on any trigger other than manual `workflow_dispatch` on `master`.
- Moving the container smoke into `pnpm verify` or `scripts/factory-verify.sh`.
- Reintroducing a configurable split-origin relay URL (#737).
- Changing product source, `Dockerfile`, `compose.yaml`, image contents, the
  env schema or any product contract.
