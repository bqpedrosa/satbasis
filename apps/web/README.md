# satbasis web app

The `@satbasis/web` workspace: the Next.js App Router frontend for satbasis, the local-first Bitcoin portfolio and cost-basis tracker. It owns the UI, local browser persistence, address derivation and the browser's direct read-only exchange calls; `packages/core` owns the domain logic and `apps/api` is the stateless relay. See the [root README](../../README.md) for the product overview and self-hosting.

## Development

Run commands from the repository root unless noted. Requires Node.js and `pnpm` as declared in the root `package.json`.

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). `pnpm dev` starts the workspace dev servers through Turborepo; to run only this app, use `pnpm --filter @satbasis/web dev`. In development, [next.config.ts](next.config.ts) rewrites `/api/*` to `http://localhost:4000`. To run the relay beside the app, copy `apps/api/.env.example` to `apps/api/.env.local` from the repository root and start the workspace dev command.

The tracked `apps/web/.env.example` contains `NEXT_PUBLIC_API_MOCKING=enabled`.

### Demo and mock mode

`NEXT_PUBLIC_API_MOCKING` is validated in `src/lib/env.ts` as `enabled` or `disabled`, defaulting to `disabled`. With `enabled`, the app opens the demo local store seeded from `@satbasis/core/fixtures` and MSW intercepts the network boundaries that remain (the price relay, node bridge and direct Strike calls), so the web app can run without `apps/api`. With `disabled`, it opens the real local store and calls the configured API. The flag is baked in at build time: changing it takes effect only after a rebuild, not after a page reload. Local `.env.local` files are ignored; the `.env.example` files are tracked.

### Build and start

```bash
pnpm --filter @satbasis/web build
pnpm --filter @satbasis/web start
```

The production server serves the app on port `3000` by default. The Next config emits standalone output for the container image.

### Lint, typecheck and tests

```bash
pnpm --filter @satbasis/web lint
pnpm --filter @satbasis/web typecheck
pnpm --filter @satbasis/web test:unit
pnpm --filter @satbasis/web test:integration:setup
pnpm --filter @satbasis/web test:integration
```

`test:integration:setup` installs the Chromium and Firefox Playwright browsers. Integration specs live in [playwright](playwright) and run against a production build started by [playwright.config.ts](playwright.config.ts) on port `3211` by default (override with `PLAYWRIGHT_PORT`), with `NEXT_PUBLIC_API_MOCKING=enabled`.

## Source layout

- `src/app` — Next.js App Router routes, layouts and colocated route components (`(app)` screens and `mock`).
- `src/components` — shared shell, navigation and providers; `src/components/ui` holds vendored shadcn/ui primitives on Base UI.
- `src/hooks` — TanStack Query hooks, one hook per file with colocated tests.
- `src/lib` — client helpers, formatting, backup, chain and browser storage; `src/lib/db` is the only module importing Dexie.
- `src/mocks` — MSW handlers and mock fixtures.
- `src/test` — shared test helpers and setup.
- `src/i18n` and `messages` — next-intl request config and English copy.
- `playwright` — isolated Playwright specs and evidence.
