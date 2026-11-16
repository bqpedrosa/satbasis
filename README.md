# zk-sats ⚡

> A private, local-first Bitcoin portfolio and cost-basis tracker.

**zk-sats** reconciles your exchange purchases with the bitcoin you hold in cold storage, so you can see your stack, your blended acquisition cost and your unrealized P&L in one place — without handing your financial history to anyone.

## Principles

**Local-first.** Your ledger, your exchange key and your wallet descriptor live in your browser. There are no accounts and no server-side database, and the app keeps working offline against the data it already holds.

**Only the backup file is encrypted.** Live browser storage is not encrypted, and the browser may clear it — after a long idle period, or when it needs the space. Export a backup to keep your ledger: the `.zksats` file is encrypted with a passphrase only you hold, and it is the copy that survives a cleared browser.

**Your descriptor leaves your device only in the passphrase-encrypted `.zksats` file you export.** An extended public key (`zpub`) is not a spending secret, but anyone holding one can derive every address you have used or will ever use, cluster them and watch your balance indefinitely — and that cannot be undone short of generating a new wallet. `zk-sats` derives addresses locally and never transmits a descriptor anywhere. Only individual addresses are ever queried.

**Run it yourself, or use ours.** The web app talks to Strike directly with your own read-only API key, so it never reaches a server at all. `apps/api` is a stateless service with no database, no stored ledger and no credentials; it exists to query an Esplora-compatible node over REST. Self-host it next to the web app, or use the hosted instance if you would rather not maintain anything. A hosted instance can see which addresses you query, and nothing else.

## Architecture

| Workspace | Role |
| --- | --- |
| `apps/web` | UI, local persistence, address derivation. |
| `apps/api` | Stateless price relay and node bridge. Never receives a key or a descriptor. |
| `packages/core` | Domain logic: schemas, parsing, derivation, FIFO engine. |

The only third party contacted before you configure anything is a price provider, because valuing the stack needs a bitcoin price.

## Development

Requires Node.js and `pnpm` (see `packageManager` in `package.json`).

```bash
pnpm install
pnpm dev
pnpm test:unit
pnpm test:integration
```

## Philosophy

Not your keys, not your coins. Not your database, not your privacy. Tracking what you own should not require telling anyone what you own.

## License

[AGPL-3.0](LICENSE)
