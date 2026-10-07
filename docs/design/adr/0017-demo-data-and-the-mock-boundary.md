# ADR-0017: Demo data lives in core fixtures; MSW mocks only surviving network boundaries

- Status: Accepted
- Date: 2026-10-07
- Issues: #31, #32, #33, #40

## Context

The app is local-first (`README.md`): the ledger, the exchange key and the
wallet descriptor live in the browser, and `apps/api` is a stateless price relay
and node bridge that never receives a key or a descriptor. `packages/core` owns
the domain schemas and the fixtures.

Demo data currently exists in two places. `apps/api` serves
`makeDemoLedgerEvents()` from core and a private `DEMO_ACQUISITIONS` array for
the portfolio; `apps/web`'s MSW handlers serve web-local fixtures for the same
`/api/v1/ledger/events`, `/api/v1/portfolio` and `/api/v1/price/series` routes.
ADR-0013 accepted that the two can drift and declined to test them.

Sources are the exception and the model to follow:
`apps/web/src/lib/sources-store.ts` seeds a local store from
`makeDemoSources()` and never puts it on the wire.

`NEXT_PUBLIC_API_MOCKING` toggles the MSW worker. With it `disabled` (the
default and `.env.local`), the web app calls the real API and shows the API's
demo data; with it `enabled`, MSW intercepts the same URLs. Neither path is more
real than the other: both are fixtures.

## Decision

1. Demo data lives once, in `@zk-sats/core/fixtures`. No module defines its own
   copy.
2. MSW mocks only network boundaries that survive in the target architecture:
   the `apps/api` price relay, the node/Electrum bridge when it exists, and the
   direct browser-to-Strike calls (#33). Tests reuse the same handlers through
   `mocks/server.ts`.
3. Local-first data is seeded into its local store from core fixtures, never
   fetched over HTTP and never mocked as HTTP: ledger events (#31), portfolio
   (derived in the browser, #32) and sources (#40).
4. `apps/api` carries no demo fixtures. It exposes only real endpoints and
   computes valuations transiently from real inputs. The current
   `makeDemoLedgerEvents()` and `DEMO_ACQUISITIONS` responses are skeleton
   scaffolding, removed when #31 and #32 land.
5. Strike is called directly from the browser with the user's read-only key
   (`README.md`). `apps/api` never proxies Strike and never receives the key, so
   MSW — not the API — is where a Strike response is faked. The same holds for
   the exchange key itself: it is read from the local store at the call site
   (CONTRIBUTING §7.6).

## Consequences

- The two-source drift ADR-0013 left untested is removed rather than guarded.
- `NEXT_PUBLIC_API_MOCKING=enabled` lets the web app run without `apps/api`, but
  only relay, bridge and Strike calls are intercepted.
- `GET /api/v1/ledger/events` and `GET /api/v1/portfolio` are temporary; they are
  deleted when local persistence and the accounting engine land. The price
  series endpoint stays.
- Portfolio is computed in `apps/web` from the local ledger and the price relay,
  not fetched as a snapshot.
- CONTRIBUTING §5.1's layout comment calls `apps/api` an "exchange proxy". That
  contradicts the rule in the same section that it never receives the user's
  exchange key, and it is corrected to "price provider, node bridge".
