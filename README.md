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

## Philosophy

Not your keys, not your coins. Not your database, not your privacy. Tracking what you own should not require telling anyone what you own.

## License

[AGPL-3.0](LICENSE)
