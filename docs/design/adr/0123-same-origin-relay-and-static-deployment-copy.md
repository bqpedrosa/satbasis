# ADR-0123: The relay is same-origin `/api` and the Deployment card is static copy

- Status: Proposed — staged for a person's approval on the diff
  (`docs/design/adr/` and `CONTRIBUTING.md` are protected paths in
  `factory.toml`); this record does not claim acceptance.
- Date: 2026-12-20
- Issues: #734
- Reads: ADR-0059 (the one-policy document CSP and its configurable relay
  origin), ADR-0065 (the framing, form and response headers that stay fixed),
  ADR-0085 (the Strike issuer origin in `connect-src`), ADR-0025 (the relay is
  the only party the browser asks), `CONTRIBUTING.md` §5.4, §7.3.1 and §7.6,
  `docs/design/app.md` §Settings, `docs/design/field-lists/settings.md`
  §Deployment, `apps/api/src/lib/env.ts` (the upstream defaults and variable
  names), `apps/web/src/lib/env.ts`, `apps/web/src/lib/api-client.ts`,
  `apps/web/src/proxy.ts`, `apps/web/src/lib/csp.ts`,
  `apps/web/src/app/(app)/settings/_components/deployment-card.tsx` and
  `apps/web/messages/en.json`
- Supersedes: the configurable relay-origin clauses named below, in ADR-0059 by
  four clauses and adjacent ADR-0085 by two clauses, without editing either
  accepted record.

  1. ADR-0059 §Decision "One policy per document response, minted at request
     time": "The policy is one pure function of `(nonce, apiOrigin,
     environment)` in `apps/web/src/lib/csp.ts`, exported through the `@/lib`
     barrel." The builder now takes `(nonce, environment)` and `CspOptions`
     carries no `apiOrigin`.
  2. ADR-0059 §"The directive set" table row for `connect-src`: "`'self'` and,
     when it differs, the validated `NEXT_PUBLIC_API_URL`'s origin". The
     directive is always `'self' https://api.strike.me`; the Strike origin
     ADR-0085 added stays and no configurable relay origin is named.
  3. ADR-0059 §"Which `NEXT_PUBLIC_API_URL` the policy names", in full. Neither
     the proxy nor the builder reads a relay URL, and
     `resolveCspApiOrigin` is removed from `apps/web/src/lib/csp.ts` and the
     `@/lib` barrel.
  4. ADR-0059 §Consequences' second bullet ("The directive set cannot regress
     silently", as it asserts `connect-src` holds the relay origin and the
     same-origin shape). The unit cases assert `'self'` and the Strike issuer
     only, in both environments, with the production `'unsafe-eval'` and
     `'unsafe-inline'` bans and the development-policy diff unchanged.
  5. ADR-0085 §Decision 1's "`https://api.strike.me` joins `connect-src` beside
     `'self'` and the validated relay origin". The issuer joins `'self'` in a
     same-origin-only policy; the rest of §1 (the browser is Strike's client and
     `apps/api` gains no route, credential or record) stands.
  6. ADR-0085 §Consequences' first bullet's "`apps/web/src/lib/csp.ts` pushes
     `STRIKE_API_ORIGIN` beside `'self'` and the relay origin in both
     environments". It pushes the issuer beside `'self'` only; the rest of that
     bullet's evidence for the issuer token stands.

## Context

The web app resolved the relay origin twice from one build-time variable:
`apiClient = hc<AppType>(env.NEXT_PUBLIC_API_URL)` in
`apps/web/src/lib/api-client.ts`, and `resolveCspApiOrigin` in
`apps/web/src/proxy.ts` fed the matching CSP branch. The browser therefore
carried a second origin that had to equal the page's for a single-config deploy,
and a misconfigured build sent both the requests and the policy to another
origin. #731's deployment direction serves the relay at `/api` on the app's own
origin, so that variable is no longer a fact about the web app.

The Settings Deployment card rendered `env.NEXT_PUBLIC_API_URL` and the
`Configured by the relay` placeholders, claiming runtime knowledge the browser
does not hold on the single-origin deployment. The default upstreams are facts
in `apps/api/src/lib/env.ts`: `CHAIN_UPSTREAM_BASE_URL` and
`PRICE_PROVIDER_BASE_URL` default to `https://mempool.space`, and
`FX_PROVIDER_BASE_URL` defaults to `https://api.frankfurter.dev/v1`.

## Decision

1. **The relay is `/api` on the document origin.** `apiClient` is
   `hc<AppType>("")`, so Hono emits `/api/...` on the page's own origin.
   `NEXT_PUBLIC_API_URL` leaves `apps/web/src/lib/env.ts`,
   `apps/web/.env.example` and `apps/web/playwright.config.ts`'s
   `webServer.env`. Local development keeps working through a
   development-only Next.js rewrite in `apps/web/next.config.ts` mapping
   `/api/:path*` to `http://localhost:4000/api/:path*`; a production build
   declares no such rewrite.
2. **The CSP names the same origin only.** `CspOptions` is `{nonce,
   environment}`, `resolveCspApiOrigin` is deleted from
   `apps/web/src/lib/csp.ts` and the `@/lib` barrel, and
   `apps/web/src/proxy.ts` reads no relay URL. `buildContentSecurityPolicy`
   always emits `connect-src 'self' https://api.strike.me`; every other
   directive and `SECURITY_HEADERS` stay as ADR-0059 and ADR-0065 fixed them.
3. **The Deployment card is read-only static copy through next-intl.** The
   rows in `apps/web/src/app/(app)/settings/_components/deployment-card.tsx`
   render `Settings.deployment.*` from `apps/web/messages/en.json` and import
   no `env`: the relay endpoint is `/api` on this origin; node and price
   provider default to `mempool.space` unless `CHAIN_UPSTREAM_BASE_URL` /
   `PRICE_PROVIDER_BASE_URL` is set; FX defaults to Frankfurter unless
   `FX_PROVIDER_BASE_URL` is set. The card issues no request, keeps no editable
   field, hosted/self-hosted column or mode badge, and no relay configuration
   or deployment-status route is added to `apps/api` or `apps/web`. The
   `Configured by the relay` string is gone.
4. **The specification and standard stay truthful.** `docs/design/app.md`
   §Settings and `docs/design/field-lists/settings.md` §Deployment state the
   static copy, and `CONTRIBUTING.md` §7.3.1 and §7.6 describe the same-origin
   `/api` client and the same-origin-only `connect-src`.

## Consequences

- **The same-origin transport is held by unit cases and a reviewable config.**
  `apps/web/src/lib/api-client.test.ts`'s "builds relay requests against
  same-origin /api with no configured origin" asserts a request path beginning
  `/api/` and no `localhost:4000`, and
  `apps/web/src/hooks/use-fx-series.test.tsx`'s "C3 — makes exactly one
  full-history request on a cold cache and stores it" asserts `/api/v1/fx/series`
  on the document origin. `apps/web/src/lib/env.ts` declares no
  `NEXT_PUBLIC_API_URL`, and `apps/web/next.config.ts`'s rewrite is gated on
  `NODE_ENV === "development"`.
- **The policy cannot regain a relay-origin branch silently.**
  `apps/web/src/lib/csp.test.ts` asserts `connect-src` is exactly `'self'
  https://api.strike.me` in both environments and every other directive and
  `SECURITY_HEADERS` unchanged; `apps/web/src/proxy.test.ts` asserts the same
  `connect-src` through the proxy in production and development and with a
  configured `NEXT_PUBLIC_API_URL` stubbed in the environment;
  `apps/web/playwright/csp.spec.ts` holds the delivered header's `connect-src`
  and empty violation list on the screens it opens.
- **The Deployment copy is held at both the screen and the browser.**
  `apps/web/src/app/(app)/settings/_components/settings-screen.test.tsx`'s
  "renders the static deployment copy for the same-origin relay and upstream
  defaults" and `apps/web/playwright/settings.spec.ts`'s case of the same name
  assert `/api on this origin`, the three upstream defaults with their
  environment variable names, and the absence of `Configured by the relay`.
  The copy itself lives in `apps/web/messages/en.json`.
- **The standard and field list are read against the change.** `CONTRIBUTING.md`
  §7.3.1 names the same-origin `/api` client, §7.6 names the same-origin-only
  `connect-src`, and `docs/design/app.md` §Settings and
  `docs/design/field-lists/settings.md` §Deployment describe the static rows.
- **No accepted record is edited.** ADR-0059 and ADR-0085 stand by their bytes
  except for the clauses named above, which this record supersedes.

## Non-goals

- **A relay configuration or deployment-status route.** No endpoint is added
  to `apps/api` or `apps/web`; decided against by #734 and
  `docs/design/app.md` §Settings.
- **A hosted/self-hosted mode badge, columns or editable deployment field.**
  Decided against by `docs/design/app.md` §Settings ("What must not happen").
- **A second locale or new i18n scaffolding.** English stays the only shipped
  locale through the existing `next-intl` messages (`CONTRIBUTING.md` §7.5).
- **Editing accepted ADR-0059 or ADR-0085 in place.** Decided against by
  `docs/design/adr/README.md`'s append-only supersession rule.
