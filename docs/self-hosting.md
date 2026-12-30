# Self-hosting

Publishing the image is a manual dispatch on `master`: run `gh workflow run publish.yml` on the `master` branch, or use Actions → Publish → Run workflow with `master` selected. Each dispatch publishes one container image to the GitHub Container Registry: `ghcr.io/bqpedrosa/satbasis`, carrying an immutable `:sha-<short-sha>` tag for the commit it built and the moving `:latest` tag. The ten newest `:sha-*` tags are kept beside `:latest`, and older ones are pruned so package storage stays bounded.

The published image is a multi-platform manifest covering `linux/amd64` and `linux/arm64`, so an Apple Silicon host pulls `:latest` without a `--platform` override.

The image serves the web app and the relay from one published port, `8080`:

```bash
docker pull ghcr.io/bqpedrosa/satbasis:latest
docker run --detach --name satbasis --publish 8080:8080 ghcr.io/bqpedrosa/satbasis:latest
```

To roll back or hold a known commit, pin its `:sha-<short-sha>` tag — the publish run prints the short sha it built:

```bash
docker pull ghcr.io/bqpedrosa/satbasis:sha-<short-sha>
docker run --detach --name satbasis --publish 8080:8080 ghcr.io/bqpedrosa/satbasis:sha-<short-sha>
```

Both `http://localhost:8080/` and `http://localhost:8080/api/v1/health` answer `200`; only port `8080` is published and the relay's internal port stays inside the container.

Alternatively, `compose.yaml` pulls the published image by default and falls back to building from the checkout:

```bash
docker compose up --detach
```

`SATBASIS_PORT` changes the published host port and `SATBASIS_IMAGE` selects another tag; the container port stays `8080`.

## Image access

The GHCR package may be private. If it is private, a pull needs a GitHub token carrying `read:packages`:

```bash
echo "$GITHUB_TOKEN" | docker login ghcr.io --username <github-user> --password-stdin
```

A package owner can make a private package public once in the package settings — a one-way change — so anonymous pulls work. If the package is already public, no login is needed.

## Environment configuration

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

## HTTPS and remote access

Encrypted backup export and restore — and the service-worker/PWA features — need a **secure context**. A browser only exposes WebCrypto's `crypto.subtle` over HTTPS or on `localhost`, so `http://localhost:8080` works while `http://<LAN-IP>:8080` does not: on a plain-HTTP LAN origin export and restore report that HTTPS or localhost is required, and the same `.satbasis` (or legacy `.zksats`) file and passphrase work once the app is opened over HTTPS or localhost.

Tailscale Serve is one way to put HTTPS in front of the loopback-bound container. With the Mac (or other host) and the client signed into the same tailnet:

```bash
tailscale serve --bg --yes http://127.0.0.1:8080
tailscale serve status   # prints https://<machine>.<tailnet>.ts.net

docker rm -f satbasis
docker run -d --name satbasis \
  -p 127.0.0.1:8080:8080 \
  -e CORS_ORIGIN=https://<machine>.<tailnet>.ts.net \
  -e TRUSTED_PROXY_HOPS=2 \
  --restart unless-stopped \
  ghcr.io/bqpedrosa/satbasis:latest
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
