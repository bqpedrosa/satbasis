# ADR-0126: The container build is credential-free and gated before landing

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-21
- Issues: #740
- Reads: ADR-0124 (the image topology and the container smoke's place outside
  the gates), ADR-0125 (publication on every master push and the smoke's place
  outside the gates), ADR-0064 (the trunk guard), ADR-0032 (lint-only changes
  run lint alone), `Dockerfile`, `package.json`, `pnpm-lock.yaml`,
  `scripts/factory-verify.sh`, `scripts/lint-only-change.mjs`,
  `scripts/image-smoke.sh`, `.github/workflows/ci.yml`, `compose.yaml`,
  `README.md`

## Context

The root `package.json` names `@dark-factory/observe` in `devDependencies`, a
git dependency on the private `bqpedrosa/dark-factory` repository. The image's
deps stage ran a workspace-root `pnpm install --frozen-lockfile --filter
@zk-sats/web... --filter @zk-sats/api...`, which still fetched that private
dependency. On a runner or clean Docker host with no git credentials the build
failed at `ERR_PNPM_GIT_FETCH_FAILED`; the `publish` job ran only on a push to
`master`, so the failure first appeared after landing, and the pull-request
`image` job would meet the same failure.

The failure reached `master` because the container build was not exercised
before landing: ADR-0124's Consequences and Non-goals and ADR-0125's Decision 1
and Consequences keep the container smoke — and with it the build — outside
`scripts/factory-verify.sh` and `pnpm verify`. A `master` push also never runs
the pull-request `image` job.

## Decision

1. **The image build carries no private git dependency and no credentials.** The
   `Dockerfile` deps stage copies a single tested helper,
   `scripts/prune-image-manifests.mjs`, and uses it to produce deterministic
   copies of the root `package.json` and `pnpm-lock.yaml` with the private
   dev-only git dependency removed before running `pnpm install
   --frozen-lockfile --filter @zk-sats/web... --filter @zk-sats/api...`. The
   tracked manifests on the host and the host/CI `pnpm install` stay unchanged,
   and the latter keeps using `OBSERVE_PLUGIN_TOKEN || AGENT_TOKEN` through the
   setup action. The helper refuses a private dependency outside
   `devDependencies` and refuses a lockfile where a private reference survives,
   so pruning fails closed. No BuildKit secret, token, new repository or
   Dependabot secret, or workflow permission change is added, and no
   `secrets.*` value is passed to any `docker build` step. A clean Docker host
   with empty `HOME`, no git credentials and an empty pnpm store builds the
   image; `docker compose build`, `scripts/image-smoke.sh`, the pull-request
   `image` job (same-repo, Dependabot and fork), the post-guard `publish` job
   and the pre-landing gate all use that same credential-free build.
2. **A pre-landing container build gate runs after `build`.** `scripts/factory-verify.sh`
   gains a `container` gate after `build` that runs `docker build` only — the
   container smoke probes stay in `scripts/image-smoke.sh` on pull requests. It
   runs for every non-lint-only delivery, reusing the existing lint-only
   classifier: a delivery whose changed paths are all markdown or the root
   `factory.toml` skips it with the other gates. It prints `PASS container` on
   success and one `FAIL container` with the build's error as `cause:` lines on
   failure, including a missing or unreachable Docker daemon — never a silent
   skip. Because the image build is credential-free, the gate needs Docker but
   no token. Root `pnpm verify`, `.githooks/pre-push`, CI's `checks` job and the
   `image` job's smoke probes keep their current scope; `pnpm verify` stays
   Docker-free.
3. **A new decision record carries the change.** This record is staged as a new
   record and no accepted record is edited. The publication contract from
   ADR-0125 stands: `publish` keeps `needs: guard`, `if: github.event_name ==
   'push'`, job-scoped `packages: write`, GHCR login with `GITHUB_TOKEN`, the
   `:sha-<short-sha>` and `:latest` tags, and the `:sha-*` prune step.

## Supersedes

- ADR-0124 §Consequences' clause that `scripts/image-smoke.sh` is "not inside
  `scripts/factory-verify.sh` or `pnpm verify`", and its §Non-goals clause "The
  container smoke stays a separate script and CI job, outside `pnpm verify` and
  `scripts/factory-verify.sh`" — insofar as the image **build** is now a
  `container` gate in `scripts/factory-verify.sh`. The smoke probes remain a
  separate script and pull-request CI job outside `pnpm verify` and
  `scripts/factory-verify.sh`.
- ADR-0125 §Decision 1's clause "the smoke stays a pull-request job outside
  `pnpm verify` and `scripts/factory-verify.sh`" and its §Consequences clause
  "The container smoke stays outside the gates" — to the same extent: the image
  build enters `scripts/factory-verify.sh`, while the smoke probes keep their
  pull-request job and stay outside `pnpm verify`.

Every other decision in ADR-0124 and ADR-0125 stands, including ADR-0125's
publication job shape, tag retention and private-package visibility rule. No
accepted record is edited.

## Consequences

- **The credential-free build is held by the Dockerfile and the helper.**
  `Dockerfile`'s deps stage runs `scripts/prune-image-manifests.mjs` before the
  frozen-lockfile filtered install; `scripts/prune-image-manifests.test.mjs`,
  run by `pnpm test:scripts`, covers the manifest and lockfile pruning, the
  refusal of a non-dev private dependency and the failure on a surviving private
  reference.
- **The pre-landing gate is held by `scripts/factory-verify.sh`.** A non-lint-only
  delivery builds the image after `build`, reporting `PASS container` or one
  `FAIL container` with cause lines; a markdown-only or root-`factory.toml`-only
  delivery exits with lint's verdict and prints no container line. The gate
  invokes `docker build` only and does not start a container or run probes.
- **The factory host needs Docker.** The machine that runs
  `scripts/factory-verify.sh` must have the Docker CLI and a reachable Docker
  daemon; with the daemon stopped the gate fails with a cause naming Docker. No
  token is added there, and `pnpm verify` remains green without Docker.
- **The CI jobs stay as ADR-0124 and ADR-0125 left them, minus the credential
  need.** The pull-request `image` job and the `publish` job build with no build
  secret; no workflow permission changes are required.
- **No product contract moves.** `Dockerfile` changes only its deps-stage
  manifest view; `compose.yaml`, the image topology, `apps/api/src/lib/env.ts`,
  schemas, stored shapes, routes, backup format and deployment copy are
  untouched.

## Non-goals

- Moving the container smoke probes into `pnpm verify` or
  `scripts/factory-verify.sh`.
- Passing a token, BuildKit secret or new repository secret into any
  `docker build`.
- Changing the host or CI `pnpm install` or the observe plugin's authenticated
  setup.
- Editing an accepted ADR.
- Changing `publish`'s trigger, guard dependency, permissions, tags or prune
  bound, or any product contract.
