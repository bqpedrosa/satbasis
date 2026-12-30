# ADR-0125: The image is published on every master push

- Corrected: #25 — the self-hosting detail cited at `README.md`
  §Self-hosting now lives in `docs/self-hosting.md`; no decision changes
- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` is a protected path in `factory.toml`); this record does
  not claim acceptance.
- Date: 2026-12-20
- Issues: #736
- Reads: ADR-0124 (the one-image/one-port topology, the baked
  `TRUSTED_PROXY_HOPS=1` and the #736 hand-off), ADR-0064 (the trunk guard and
  the clause this record supersedes), ADR-0123 (the same-origin `/api` transport
  and static Deployment copy), ADR-0085 (the browser calls Strike directly),
  `.github/workflows/ci.yml`, `Dockerfile`, `compose.yaml`,
  `scripts/image-smoke.sh`, `README.md`, `apps/api/src/lib/env.ts`,
  `docs/design/field-lists/settings.md` §Deployment

## Context

ADR-0124 made zk-sats one container image on one published port and handed
publishing it to GHCR and the README self-hosting quickstart to #736. The image
exists, `compose.yaml` already names `ghcr.io/bqpedrosa/zk-sats:latest` as its
default, and the container smoke runs as a pull-request CI job, but no workflow
publishes the image yet.

ADR-0064 made a push to `master` run the trunk guard and nothing else. Publishing
the image on that push extends the same trunk path: the guard stays the
clean-environment gate, and the publish job hangs off its success rather than
introducing a release pipeline.

The ticket asks for a bounded count of retained `:sha-*` tags without naming the
number. This record declares it as `10`, beside `:latest`, so the private-package
storage stays bounded and a person approves the number on the protected-path
diff.

## Decision

1. **Trunk publication after the guard, with no release-tag ceremony.** A
   `publish` job in `.github/workflows/ci.yml` runs only on a `push` to
   `master`, only after the `guard` job succeeds (`needs: guard`), and never on a
   pull request. It has no tag, release or manual prerequisite. The `guard`,
   `checks`, `image` and `integration` jobs and `scripts/image-smoke.sh` keep
   their existing behaviour; the smoke stays a pull-request job outside
   `pnpm verify` and `scripts/factory-verify.sh`.
2. **Immutable commit tag and moving latest.** The job builds the repository's
   root `Dockerfile` and pushes it to `ghcr.io/bqpedrosa/zk-sats` as both
   `:sha-<short-sha>` for the pushed commit (the first seven characters of
   `GITHUB_SHA`, immutable) and `:latest` (moving). It authenticates to GHCR with
   `GITHUB_TOKEN` under a job-scoped `packages: write` permission while the
   workflow default stays `contents: read`.
3. **Bounded `:sha-*` retention.** The job declares `KEEP_SHA_TAGS: 10` and,
   after publishing, lists the container package's versions and deletes older
   `:sha-*` versions through the GitHub REST API. `:latest` and the newest ten
   `:sha-*` tags are kept, ordered by version creation time, so a tag within the
   bound is never pruned; a version carrying `:latest` is kept regardless of its
   other tags. The bound keeps private-package storage within the free package
   quota without deleting the rollback window the quickstart names.
4. **The package stays private until the repository is public.** While the
   repository is private the GHCR package is private, and a pull needs a token
   with `read:packages`. Once the repository is public, its owner flips the
   package to Public once in the package settings — a one-way change — so
   anonymous pulls work. The workflow does not automate that visibility flip.
5. **The README documents the self-host quickstart and the image defaults.** A
   Self-hosting section shows pulling `:latest` or pinning `:sha-<short-sha>`,
   running one container on one host port to container port `8080`, and
   `docker compose up` as the alternative. It lists the image defaults for
   `CHAIN_UPSTREAM_BASE_URL`, `CHAIN_UPSTREAM_ALLOWED_HOSTS`,
   `PRICE_PROVIDER_BASE_URL`, `FX_PROVIDER_BASE_URL`, `CORS_ORIGIN` and
   `TRUSTED_PROXY_HOPS`, names the private-package `read:packages` requirement
   and the one-way owner visibility flip, names no hosting provider, and keeps
   the privacy statement: the browser calls Strike directly with the user's key
   and the operator's relay sees only queried addresses.

## Supersedes

ADR-0064 §Decision 1's clause "A push to master runs one guard job, and nothing
else" — a push to `master` now runs the guard and, after it succeeds, the
`publish` job. Every other ADR-0064 decision stands: the guard still asks the
clean-environment question with checkout, the frozen-lockfile setup action and
`pnpm build`, `Checks` and `Integration tests` stay gated to `pull_request`, and
no schedule is added to `ci.yml`. This record also answers ADR-0124's
§Consequences and §Non-goals hand-off to #736. No accepted record is edited.

## Consequences

- **The trunk path is held by `.github/workflows/ci.yml`.** The `publish` job's
  `needs: guard`, `if: github.event_name == 'push'`, job-scoped `packages:
  write` permission and `KEEP_SHA_TAGS: 10` declare the publication;
  `docs/self-hosting.md` states the tags, the access rules and the image
  defaults.
- **The tag retention is bounded by the workflow, not by an external cleanup.**
  The pruning step keeps `:latest` and the newest ten `:sha-*` versions and
  deletes older ones; its log names each pruned package version, so the first
  master push answers the endpoint and permission assumptions visibly.
- **The container smoke stays outside the gates.** The `image` CI job and
  `scripts/image-smoke.sh` are unchanged and remain outside `pnpm verify` and
  `scripts/factory-verify.sh`.
- **No product contract moves.** `Dockerfile`, `compose.yaml`,
  `apps/api/src/lib/env.ts` and every schema, stored shape, route and backup
  member are untouched.
- **The visibility flip is a person's one-way action.** Automating it would
  make an irreversible package-visibility decision from a workflow, so it stays
  a documented owner action taken when the repository becomes public.

## Non-goals

- Automating the GHCR package visibility flip.
- A release-tag cut workflow or tag-triggered publication.
- Moving the container smoke into `pnpm verify` or `scripts/factory-verify.sh`.
- Reintroducing a configurable split-origin relay URL (#737).
- Changing the image, compose defaults, env schema or any product contract.
