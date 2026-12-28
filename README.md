**Not financial or tax advice.** satbasis is a local-first portfolio and cost-basis tracker. Figures are estimates for information only — not financial, tax, or legal advice. Verify calculations against your records and consult a qualified tax professional.

# zk-sats ⚡

> A private, local-first Bitcoin portfolio and cost-basis tracker.

**zk-sats** reconciles your exchange purchases with the bitcoin you hold in cold storage, so you can see your stack, your blended acquisition cost and your unrealized P&L in one place — without handing your financial history to anyone.

## Principles

**Local-first.** Your ledger, your exchange key and your wallet descriptor live in your browser. CSV statements are parsed on this device. There are no accounts and no server-side database, and the app keeps working offline against the data it already holds.

**Only the backup file is encrypted.** Live browser storage is not encrypted, and the browser may clear it — after a long idle period, or when it needs the space. Export a backup to keep your ledger: the `.satbasis` file is encrypted with a passphrase only you hold, and it is the copy that survives a cleared browser (legacy `.zksats` backups still restore).

**Your descriptor leaves your device only in the passphrase-encrypted `.satbasis` file you export.** An extended public key (`zpub`) is not a spending secret, but anyone holding one can derive every address you have used or will ever use, cluster them and watch your balance indefinitely — and that cannot be undone short of generating a new wallet. `zk-sats` derives addresses locally and never transmits a descriptor anywhere. Only individual addresses are ever queried.

**Only the relay at this address sees your queries.** The browser calls the connected exchange directly with your own read-only API key, so it never reaches a server at all. `apps/api` is a stateless service with no database, no stored ledger and no credentials; it exists to query an Esplora-compatible node over REST. Whoever runs the relay at this address can see which addresses are queried, and nothing else.

**A stored exchange key leaves only in the encrypted backup and direct exchange requests.** A read-only key you choose to keep on this device leaves it only inside the passphrase-encrypted `.satbasis` file you export and in direct requests to the exchange that issued it.

## Supported sources

- **Strike** — monthly account statements (CSV) and a read-only Strike API key, which reconciles the account's balance and deposits against the ledger from the browser.
- **Coinbase** — Coinbase transaction-history exports (CSV) only. There is no Coinbase API integration and no balance reconciliation. Eight Coinbase transaction types are not mapped and are reported as unrecognised: `Convert`, `Staking Income`, `Rewards Income`, `Coinbase Earn`, `Learning Rewards`, `Asset Migration`, `Pro Withdrawal` and `Pro Deposit`.
- **Watch-only wallet** — an account-level extended public key descriptor (`zpub` or `xpub`); addresses are derived locally and only individual addresses are queried.
- **Manual entries** — entered by hand.

## Architecture

| Workspace | Role |
| --- | --- |
| `apps/web` | UI, local persistence, address derivation. |
| `apps/api` | Stateless price relay and node bridge. Never receives a key or a descriptor. |
| `packages/core` | Domain logic: schemas, parsing, derivation, FIFO engine. |

The only third party contacted before you configure anything is a price provider, because valuing the stack needs a bitcoin price.

## Setup

Requires Node.js and `pnpm` (see `packageManager` in `package.json`).

```bash
pnpm install
pnpm hooks:install
pnpm dev
pnpm test:unit
pnpm test:integration
```

`pnpm hooks:install` points `core.hooksPath` at `.githooks`, and the pre-push hook it enables is the local half of the gate: it runs `pnpm verify` — lint, typecheck, the unit suite and the build — against `HEAD`, and `pnpm check:commits` against the commits actually being pushed, so a tree or a message that breaches [CONTRIBUTING.md](CONTRIBUTING.md) §2.2 is refused before it leaves the machine. `pnpm verify` reads the files on disk rather than a git object, so it is evidence about the commit only when the tree is clean and `HEAD` is the ref being pushed: the hook says so and skips rather than reporting a run that would mean nothing, and `git push --no-verify` bypasses both steps deliberately.

A change is worked on in a draft pull request, and marked ready for review once `pnpm verify` passes on the commit it delivers — that is when CI runs `pnpm verify` and the integration tests on it. Nothing runs them per push, and a review judges the commits the branch delivers, so an uncommitted change is part of what nobody judges. [CONTRIBUTING.md](CONTRIBUTING.md) §3.3 states when a change is ready to merge.

The factory's `scripts/factory-verify.sh` additionally runs the pre-landing container-build gate and needs a Docker CLI with a reachable daemon on the machine that runs it; that image build carries no credentials. `pnpm verify` itself remains Docker-free.

## Self-hosting

Publishing the image is a manual dispatch on `master`: run `gh workflow run publish.yml` on the `master` branch, or use Actions → Publish → Run workflow with `master` selected. Each dispatch publishes one container image to the GitHub Container Registry: `ghcr.io/bqpedrosa/zk-sats`, carrying an immutable `:sha-<short-sha>` tag for the commit it built and the moving `:latest` tag. The ten newest `:sha-*` tags are kept beside `:latest`, and older ones are pruned so package storage stays bounded.

The published image is a multi-platform manifest covering `linux/amd64` and `linux/arm64`, so an Apple Silicon host pulls `:latest` without a `--platform` override.

The image serves the web app and the relay from one published port, `8080`:

```bash
docker pull ghcr.io/bqpedrosa/zk-sats:latest
docker run --detach --name zk-sats --publish 8080:8080 ghcr.io/bqpedrosa/zk-sats:latest
```

To roll back or hold a known commit, pin its `:sha-<short-sha>` tag — the publish run prints the short sha it built:

```bash
docker pull ghcr.io/bqpedrosa/zk-sats:sha-<short-sha>
docker run --detach --name zk-sats --publish 8080:8080 ghcr.io/bqpedrosa/zk-sats:sha-<short-sha>
```

Both `http://localhost:8080/` and `http://localhost:8080/api/v1/health` answer `200`; only port `8080` is published and the relay's internal port stays inside the container.

Alternatively, `compose.yaml` pulls the published image by default and falls back to building from the checkout:

```bash
docker compose up --detach
```

`ZK_SATS_PORT` changes the published host port and `ZK_SATS_IMAGE` selects another tag; the container port stays `8080`.

### Image access

The GHCR package may be private. If it is private, a pull needs a GitHub token carrying `read:packages`:

```bash
echo "$GITHUB_TOKEN" | docker login ghcr.io --username <github-user> --password-stdin
```

A package owner can make a private package public once in the package settings — a one-way change — so anonymous pulls work. If the package is already public, no login is needed.

### Environment configuration

The image reads its configuration from the environment and bakes these defaults:

| Variable | Image default | Meaning |
| --- | --- | --- |
| `CHAIN_UPSTREAM_BASE_URL` | `https://mempool.space` | Esplora-compatible node the relay queries |
| `CHAIN_UPSTREAM_ALLOWED_HOSTS` | `mempool.space` | Comma-separated host allowlist the relay will query |
| `PRICE_PROVIDER_BASE_URL` | `https://mempool.space` | Price provider the relay reads |
| `FX_PROVIDER_BASE_URL` | `https://api.frankfurter.dev/v1` | FX rate provider the relay reads |
| `CORS_ORIGIN` | `http://localhost:8080` | Origin the relay accepts; set it to the address you serve the app at |
| `TRUSTED_PROXY_HOPS` | `1` | Proxy hops the relay trusts; the in-image proxy is one hop, and the relay schema's own default is `0`. Override it when another proxy sits in front |

Pass overrides with `docker run -e VARIABLE=value …` or the matching entries in `compose.yaml`.

### HTTPS and remote access

Encrypted backup export and restore — and the service-worker/PWA features — need a **secure context**. A browser only exposes WebCrypto's `crypto.subtle` over HTTPS or on `localhost`, so `http://localhost:8080` works while `http://<LAN-IP>:8080` does not: on a plain-HTTP LAN origin export and restore report that HTTPS or localhost is required, and the same `.satbasis` (or legacy `.zksats`) file and passphrase work once the app is opened over HTTPS or localhost.

Tailscale Serve is one way to put HTTPS in front of the loopback-bound container. With the Mac (or other host) and the client signed into the same tailnet:

```bash
tailscale serve --bg --yes http://127.0.0.1:8080
tailscale serve status   # prints https://<machine>.<tailnet>.ts.net

docker rm -f zk-sats
docker run -d --name zk-sats \
  -p 127.0.0.1:8080:8080 \
  -e CORS_ORIGIN=https://<machine>.<tailnet>.ts.net \
  -e TRUSTED_PROXY_HOPS=2 \
  --restart unless-stopped \
  ghcr.io/bqpedrosa/zk-sats:latest
```

Replace `<machine>.<tailnet>.ts.net` with the hostname `tailscale serve status` prints.

- **Loopback bind.** `-p 127.0.0.1:8080:8080` publishes the container only on the host's loopback interface, so Tailscale Serve is the sole way in from another machine.
- **`CORS_ORIGIN`.** Set it to exactly the origin the app is served at. The browser calls the relay at `/api` on its own origin, and the relay's origin check accepts only that configured origin.
- **`TRUSTED_PROXY_HOPS=2`.** With Tailscale Serve in front of the in-image proxy there are two proxy hops: one for the in-image proxy and one for Tailscale Serve. The relay reads the client identifier from the forwarded chain at the trusted depth rather than a spoofable entry a client could add on the left.

Operational limits to keep in mind:

- The host (for example the Mac) must stay awake and online for the container to answer.
- Each client (for example the iPhone) must be connected to Tailscale.
- Tailscale Serve is private to your tailnet.
- Never router-forward port `8080` to the public internet: the app has no login gate.

Self-hosting changes only who runs the relay: the browser still calls the connected exchange directly with the read-only key the user holds; the wallet descriptor leaves the device only inside the passphrase-encrypted `.satbasis` backup a person exports, and a stored exchange key leaves only in that backup and in direct requests to the exchange that issued it; the operator's relay sees which addresses are queried and nothing else. The app talks to the relay at `/api` on the same origin and has no configurable relay URL.

## Philosophy

Not your keys, not your coins. Not your database, not your privacy. Tracking what you own should not require telling anyone what you own.

## License

This project is licensed under the GNU Affero General Public License v3.0 only (AGPL-3.0-only). See [LICENSE](LICENSE) for the full license text.

Copyright © Bernardo Pedrosa.

Third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
