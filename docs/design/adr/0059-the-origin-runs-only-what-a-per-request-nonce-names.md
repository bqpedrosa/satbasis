# ADR-0059: The origin runs only what a per-request nonce names

- Status: Accepted
- Date: 2026-11-18
- Issues: #193
- Answers: ADR-0047 §2's fourth exposure bullet — "the no-third-party-script rule
  that keeps a foreign script out of the origin rests on a strict
  Content-Security-Policy the app does not yet ship (#193), so today it is a rule
  the project keeps rather than a header the browser enforces" — and ADR-0048
  §Consequences' echo of it, "the strict Content-Security-Policy is not shipped
  (#193)". The condition both sentences name has landed: the header is shipped.
  Neither record is amended, replaced or superseded.
- Supersedes: none.
- Reads: `CONTRIBUTING.md` §5.2, §5.4, §5.5, §7.2, §7.6 and §4.10; ADR-0025 (the
  relay is the only party the browser asks); ADR-0029 and ADR-0030 (the client
  asks the relay and no chain service); ADR-0047 §10 (no direct exchange call
  exists yet); ADR-0055 (a stale sentence in an accepted record is superseded,
  never edited); #427 (the security headers this change does not add)

## Context

`CONTRIBUTING.md` §7.6 has said since before this change that "a strict
Content-Security-Policy is part of the design, not a later hardening task", and
the app did not send one. `apps/web/next.config.ts` declared no `headers()`, no
request-time file set one, and no `<meta http-equiv>` carried one, so the rule
that keeps a foreign script out of the origin was a rule the project kept rather
than a bound the browser applied. ADR-0047 §2 permits a read-only Strike key in
plaintext IndexedDB and names that gap as the exposure it rests on; ADR-0048
repeats it as one of the statements no test can hold.

The installed framework is Next 16.4.6, which retired the `middleware` file
convention in favour of `proxy` (`PROXY_FILENAME` in
`next/dist/lib/constants.js`), warns on the old name, and refuses to run when
both files exist. It reads a script nonce from the request's
`content-security-policy` header (`next/dist/server/app-render/get-script-nonce-from-header.js`,
reached from `parse-request-headers.js`) and threads that value into the
bootstrap scripts, the flight data and the metadata stream. Those two facts shape
the decision below.

## Decision

### One policy per document response, minted at request time

`apps/web/src/proxy.ts` — the file Next 16 loads, with no `middleware.ts` beside
it — mints a fresh nonce per request, builds the policy from it, and sets the
same value on two places:

- the **request** headers Next renders (`NextResponse.next({ request: {
  headers } })`), because that is the header Next parses for the nonce; and
- the **response** headers the browser enforces.

A matcher skips `_next/static`, `_next/image`, `favicon.ico` and every path with
a file extension, so the response that carries a document — an app route,
`/mock`, an unmatched path — carries the header, and a chunk or an icon does not.
`apps/web/next.config.ts` declares no `headers()` entry: two
`Content-Security-Policy` headers on one response are enforced as an
intersection, and the stricter one would discard the other's nonce. The nonce
itself travels to `next-themes` as the `x-nonce` request header, read by the root
layout.

The policy is one pure function of `(nonce, apiOrigin, environment)` in
`apps/web/src/lib/csp.ts`, exported through the `@/lib` barrel. Nothing else in
the app knows a policy exists; the browser applies it.

### The directive set

| Directive | Value | Why |
| --- | --- | --- |
| `default-src` | `'self'` | the fallback every unlisted fetch type is judged by |
| `script-src` | `'self' 'nonce-<per-request>' 'strict-dynamic'` | scripts the origin serves, plus scripts a nonce-bearing script creates |
| `style-src` | `'self' 'unsafe-inline'` | the vendored primitives write `style` attributes and `next-themes` writes a `<style>` element; see below |
| `img-src` | `'self'` | the app loads no remote image and `next/font` self-hosts its files |
| `font-src` | `'self'` | the Geist faces are emitted by `next/font` from the origin |
| `connect-src` | `'self'` and, when it differs, the validated `NEXT_PUBLIC_API_URL`'s origin | the relay is the only party the browser asks (ADR-0025) |
| `worker-src` | `'self'` | the mock worker is served from the origin; see below |
| `object-src` | `'none'` | no plugin, no `<object>` |
| `base-uri` | `'none'` | a document cannot be re-based under the origin's scripts |

A development build adds exactly one token, `'unsafe-eval'`, to `script-src`,
because the development compiler needs it; a production build never carries it.
The builder's unit case asserts the split in both directions, and
`apps/web/src/proxy.test.ts` drives `env.NODE_ENV` through the proxy: a
production build selects the policy without `'unsafe-eval'`, a development build
the one with it.

### Why a nonce and not a hash list

Next injects inline bootstrapping whose content moves with every build, so a hash
list is regenerated per deploy and one stale hash is a blank page: a
self-inflicted outage where a security bound was wanted. `'unsafe-inline'` is the
other rejected shape — the header would exist and bind nothing, which is the
reason §7.6 names it at all. `'strict-dynamic'` resolves the backwards ladder to
the strictest token a modern browser supports.

### What a route that reads the nonce gives up statically: nothing

A page that reads the bounded-by-request nonce renders dynamically, so Next's
static optimisation is unavailable on it. The cost the change accepted is
already paid: the root layout has always read request headers through
`next-intl`'s `getLocale` and `next/headers`, so every document is rendered per
request. `apps/web/playwright/csp.spec.ts` asserts a per-request nonce on `/`,
`/mock` and an unmatched path, and a second request to `/` carries a different
one — a document served from a prerender can carry neither.

### `style-src 'unsafe-inline'`, and the sites that need it

A hash covers a `<style>` element and never a `style` attribute, and the inline
styles the tree actually writes are attributes:

- `apps/web/src/components/ui/chart.tsx:248` and `:333` pass chart colours as
  `style={{ … }}` custom properties;
- `apps/web/src/components/ui/sidebar.tsx:132`, `:196` and `:610` pass the
  sidebar's widths the same way;
- `next-themes` — mounted at `apps/web/src/app/layout.tsx` with
  `disableTransitionOnChange` — writes a `<style>` element when the theme
  changes.

The primitives are shadcn CLI output and §4.10 and §7.2 keep them as they ship,
so the attributes cannot be replaced with classes here. CSP 3's `'unsafe-hashes'`
reaches an attribute only with a fixed value, and a runtime width or colour is
not one. The `style-src-elem` / `style-src-attr` split is declined: an attribute
allowance cannot be narrowed below what the primitives already write, so the
split buys nothing where the tree needs it and adds two directives a framework
upgrade can silently break. `script-src` stays strict regardless, which is the
half that bounds a foreign script.

### `worker-src 'self'`, because `'strict-dynamic'` suppresses host matching

`worker-src` falls back through `child-src` to `script-src`, and a `script-src`
carrying `'strict-dynamic'` suppresses host-source matching. Without an explicit
`worker-src`, the mock worker `playwright.config.ts` starts the app with is the
first thing a strict policy breaks, and it breaks as a blank page.

### No script-src eval, and where the eval probe came from

The production policy carries no `'unsafe-eval'`. The tree's Zod object schemas
probe `new Function("")` at construction to choose a JIT fast path, and a strict
policy reports that probe as a `securitypolicyviolation` even though Zod catches
the throw. `apps/web/src/instrumentation-client.ts` calls
`z.config({ jitless: true })` on the Zod instance the app shares, and its unit
case pins the flag. Next requires the client instrumentation modules before it
requires the app router and hydrates (`next/dist/client/app-next.js`), which is
why a module beside the layout reaches the schemas the graph constructs. The
browser case in `apps/web/playwright/csp.spec.ts` is what holds the policy side,
collecting an empty violation list on the screens it opens, and the
alternative — allowing `'unsafe-eval'` in production — is the weakening this
record exists to refuse.

### The baseline tokens and headers this change declines

The house browser guidance's Phase 3 baseline names more than this change ships.
Each omission is a decision, not an oversight:

- **A violation report and a `report-only` rollout.** `CONTRIBUTING.md` §7.6 bans
  telemetry, and a reporting endpoint is one; #193's out-of-scope names both.
- **`'report-sample'`.** It shapes the sample a report would carry, and there are
  no reports. It would be harmless, and it is left out so the directive set has
  one rule: a token appears because a criterion needs it.
- **`frame-ancestors`, `form-action`, `Trusted Types`
  (`require-trusted-types-for 'script'`) and the response headers this change does
  not add (`Referrer-Policy`, `X-Content-Type-Options`, `Permissions-Policy`,
  `Strict-Transport-Security`).** #427 carries their values and criteria. Trusted
  Types additionally needs `next-themes`' theme bootstrap — written through
  React's `dangerouslySetInnerHTML`, a string sink Trusted Types blocks — to move
  first; it cannot land in this repository until that upstream write changes.

### Which `NEXT_PUBLIC_API_URL` the policy names

The proxy reads the validated `NEXT_PUBLIC_API_URL` at request time through the
Zod schema (`apps/web/src/lib/env.ts`, §5.5), takes `new URL(...).origin`, and
names it in `connect-src` only when it differs from the request's own origin —
the Playwright run sets it to the app's own base URL (`webServer.env` in
`apps/web/playwright.config.ts`), so there the directive is `'self'` alone, which
`apps/web/playwright/csp.spec.ts` asserts on every document it opens. The client
bundle's copy of the same variable is inlined at build. The two agree in a
single-config deploy and disagree in exactly the deploy whose client bundle
already calls the wrong origin; the policy does not create that hazard. `'self'`
stays in `connect-src` beside the relay origin because the
app's own router fetches route payloads from the document's origin, and a
`connect-src` without `'self'` blocks every client-side navigation.

## Consequences

- **Every document response carries exactly one policy, and its nonce is the
  scripts' nonce.** `apps/web/playwright/csp.spec.ts` asserts one
  `content-security-policy` header on `/`, `/mock` and an unmatched path, that
  the header's `'nonce-…'` equals the `nonce` property of the document's
  `<script>` elements, that a second request to `/` carries a different nonce,
  and that `connect-src` there is `'self'` alone. A fresh checkout runs it with
  `pnpm --filter @zk-sats/web exec playwright test playwright/csp.spec.ts`; the
  same header is visible from `pnpm --filter @zk-sats/web build && pnpm
  --filter @zk-sats/web start` followed by `curl -sD - http://localhost:3000/`.
- **The directive set cannot regress silently.** `apps/web/src/lib/csp.test.ts`
  names each directive and its sources, asserts `connect-src` holds `'self'` and
  the relay origin and no wildcard, asserts the same-origin shape, and asserts
  the production policy carries no `'unsafe-eval'` and no `'unsafe-inline'` in
  `script-src` while the development policy differs by exactly `'unsafe-eval'`.
  `apps/web/src/proxy.test.ts` selects the policy through `env.NODE_ENV`, so a
  production build is asserted to carry no `'unsafe-eval'`, and
  `apps/web/playwright/csp.spec.ts` asserts the same of the policy the built app
  serves, narrowing `connect-src` to `'self'` under the run.
  `pnpm --filter @zk-sats/web test:unit` runs the unit cases.
- **The nonce is minted once and handed to the render.**
  `apps/web/src/proxy.test.ts` asserts one policy per response — counting
  `default-src` in the header value, because a `Headers` object lists a name once
  however many values it carries — a fresh nonce across two calls, and that the
  same nonce and policy are the request headers Next renders with.
- **A render under the policy raises no violation.** The suite's `webServer`
  runs `pnpm build && pnpm start` (`apps/web/playwright.config.ts`), and each
  document case asserts the served policy carries no `'unsafe-eval'`, so a
  development server cannot pass. `apps/web/playwright/csp.spec.ts` collects
  `securitypolicyviolation` events on Home, Activity, Sources, Settings and
  `/mock`, after a sidebar navigation, with a stored theme applied, and with the
  mock worker answering an intercepted API call; every case asserts the
  collected list is empty.
- **The rule §7.6 states is now the bound the browser applies.**
  `CONTRIBUTING.md` §7.6 names the header, the directives and the one origin it
  allows, and points at the builder and the browser case. The section keeps
  `review` as its oracle because no command reads prose.
- **ADR-0047 and ADR-0048 are answered, not edited.** Their sentences are quoted
  in this record's header; their bytes stand, and the index row below is what
  makes the answer followable.

## Non-goals

- **A violation reporting endpoint and a `report-only` rollout.** §7.6 bans
  telemetry and #193's out-of-scope names both; decided against, not deferred.
- **`frame-ancestors`, `form-action`, `Trusted Types`, and the other security
  headers.** #427 carries them, with their criteria and their own out-of-scope.
- **Allowing a third-party origin.** Adding one is a decision for an ADR, not a
  configuration change; there is no direct exchange call to allow yet
  (ADR-0047 §10).
- **The `style-src-elem` / `style-src-attr` split.** Declined above, with the
  sites that make it buy nothing.
- **Disabling Zod's JIT anywhere but the browser.** The client instrumentation
  hook is where the policy is enforced; the server and the node test projects do
  not evaluate scripts under it, so they keep the default.
