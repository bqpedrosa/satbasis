**Not financial or tax advice.** satbasis is a local-first portfolio and cost-basis tracker. Figures are estimates for information only — not financial, tax, or legal advice. Verify calculations against your records and consult a qualified tax professional.

# satbasis ⚡

> A privacy-first, local-first Bitcoin portfolio and cost-basis tracker.

<table>
  <tr>
    <td valign="top"><img src="docs/assets/demo.gif" alt="satbasis desktop demo in dark mode: Home portfolio, Activity ledger, Sources list and Settings privacy notes" width="680"></td>
    <td valign="top"><img src="docs/assets/demo-mobile.gif" alt="satbasis mobile demo in dark mode: Home portfolio, Activity ledger detail, Sources list and Settings privacy notes" width="196"></td>
  </tr>
</table>

**satbasis** reconciles your exchange purchases with the bitcoin you hold in cold storage, so you can see your stack, your blended acquisition cost and your unrealized P&L in one place — without handing your financial history to anyone.

## Principles

**Local-first.** Your ledger, your exchange key and your wallet descriptor live in your browser. CSV statements are parsed on this device. There are no accounts and no server-side database, and the app keeps working offline against the data it already holds.

**Only the backup file is encrypted.** Live browser storage is not encrypted, and the browser may clear it — after a long idle period, or when it needs the space. Export a backup to keep your ledger: the `.satbasis` file is encrypted with a passphrase only you hold, and it is the copy that survives a cleared browser (legacy `.zksats` backups still restore).

**Your descriptor leaves your device only in the passphrase-encrypted `.satbasis` file you export.** An extended public key (`zpub`) is not a spending secret, but anyone holding one can derive every address you have used or will ever use, cluster them and watch your balance indefinitely — and that cannot be undone short of generating a new wallet. `satbasis` derives addresses locally and never transmits a descriptor anywhere. Only individual addresses are ever queried.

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

Requires Node.js and `pnpm` (see `packageManager` in `package.json`). From a clean clone, run the demo locally:

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in a browser. The tracked `apps/web/.env.example` sets `NEXT_PUBLIC_API_MOCKING=enabled`, so copying it to `apps/web/.env.local` turns on demo/mock mode: the app seeds its demo store from the bundled fixtures and MSW answers the surviving network boundaries, so the web app runs without `apps/api`. The flag defaults to `disabled` when unset and is read at build time — changing `NEXT_PUBLIC_API_MOCKING` takes effect only after a rebuild, not by reloading the page. Local `.env.local` files are ignored; commit only the `.env.example` files. Where the relay runs as well, copy its example before starting `pnpm dev`:

```bash
cp apps/api/.env.example apps/api/.env.local
```

In development the web app rewrites `/api/*` to `http://localhost:4000`, where the relay reads `apps/api/.env.local`. [apps/api/.env.example](apps/api/.env.example) documents the relay defaults and can be copied unchanged.

Run the unit and integration suites with:

```bash
pnpm test:unit
pnpm test:integration:setup
pnpm test:integration
```

`pnpm test:integration:setup` installs the Chromium and Firefox Playwright browsers the integration suite needs, and must run before `pnpm test:integration`.

Optionally install the local git hooks:

```bash
pnpm hooks:install
```

`pnpm hooks:install` points `core.hooksPath` at `.githooks`, and the pre-push hook it enables is the local half of the gate: it runs `pnpm verify` — lint, typecheck, the unit suite and the build — against `HEAD`, and `pnpm check:commits` against the commits actually being pushed, so a tree or a message that breaches [CONTRIBUTING.md](CONTRIBUTING.md) §2.2 is refused before it leaves the machine. `pnpm verify` reads the files on disk rather than a git object, so it is evidence about the commit only when the tree is clean and `HEAD` is the ref being pushed: the hook says so and skips rather than reporting a run that would mean nothing, and `git push --no-verify` bypasses both steps deliberately.

## Self-hosting

```bash
docker pull ghcr.io/bqpedrosa/satbasis:latest
docker run --detach --name satbasis --publish 8080:8080 ghcr.io/bqpedrosa/satbasis:latest
```

See [docs/self-hosting.md](docs/self-hosting.md) for publishing, rollback tags, `docker compose`, image access, environment configuration, HTTPS and remote access, and operational limits.

## Philosophy

Not your keys, not your coins. Not your database, not your privacy. Tracking what you own should not require telling anyone what you own.

## License

This project is licensed under the GNU Affero General Public License v3.0 only (AGPL-3.0-only). See [LICENSE](LICENSE) for the full license text.

Copyright © Bernardo Pedrosa.

Third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
