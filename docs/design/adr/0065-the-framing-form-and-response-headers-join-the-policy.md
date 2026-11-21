# ADR-0065: The framing, form and response headers join the policy

- Status: Accepted
- Date: 2026-11-20
- Issues: #427
- Answers: ADR-0059 §"The baseline tokens and headers this change declines" —
  "`frame-ancestors`, `form-action`, `Trusted Types` … and the response headers
  this change does not add (`Referrer-Policy`, `X-Content-Type-Options`,
  `Permissions-Policy`, `Strict-Transport-Security`). #427 carries their values
  and criteria" — and §Non-goals' echo of it. This record carries five of those
  six; `Strict-Transport-Security` is the ticket's own out-of-scope. ADR-0059's
  bytes do not move, and neither does ADR-0047's or ADR-0048's.
- Supersedes: none.
- Reads: `CONTRIBUTING.md` §7.6 (the one-policy bullet this change extends) and
  §4.10 (no comment in `apps/web/src`, which is why each reason is here);
  ADR-0059 (the shape this change copies and the hand-off it answers);
  `apps/web/src/lib/csp.ts` (the builder and the header constant),
  `apps/web/src/proxy.ts` (the one place a response is given the set),
  `apps/web/src/lib/csp.test.ts`, `apps/web/src/proxy.test.ts` and
  `apps/web/playwright/csp.spec.ts` (the evidence).

## Context

ADR-0059 shipped one header for every document response: a per-request
`Content-Security-Policy` built by `buildContentSecurityPolicy` in
`apps/web/src/lib/csp.ts` and set by `apps/web/src/proxy.ts`. Its own record says
why the set stopped there — #193's out-of-scope narrowed it to the one §7.6
names — and hands the rest to #427, quoting the five directives and headers it
declines. `CONTRIBUTING.md` §7.6 makes a policy "part of the design, not a later
hardening task", and until this change the policy had no framing bound and no
form bound, and no response carried a referrer policy, a content-type policy or a
permissions policy.

No document under `docs/design/` describes those headers: a search of the tree
for `nosniff`, `Referrer-Policy`, `Permissions-Policy` and `X-Frame-Options`
reaches ADR-0059's hand-off sentence and nothing else. The ticket is the only
statement of the set, so this record is what makes it a specification rather than
a diff, as `AGENTS.md` requires ("A gap a change finds is fixed in that change,
and the decision the fix took is recorded with it").

## Decision

### The two directives

Both are appended to the policy `buildContentSecurityPolicy` already returns, so
the one table that pins every directive pins them too.

| Directive | Value | Why |
| --- | --- | --- |
| `frame-ancestors` | `'none'` | the app is never meant to be embedded, and the directive is the bound every browser `next@16.4.6` supports evaluates (`apps/web/package.json`) |
| `form-action` | `'self'` | a form whose submission no script intercepts cannot post to another origin |

`form-action 'self'` narrows nothing the tree does today: the two `<form>`
elements — `apps/web/src/app/(app)/settings/_components/backup-dialog.tsx` and
`apps/web/src/app/(app)/sources/_components/intake-form.tsx` — carry `onSubmit`
and neither carries an `action`, so no native submission leaves the origin. The
directive is the floor for the submission a later change forgets to intercept.

### The three response headers

All three are one module-scope `as const` value, `SECURITY_HEADERS`, beside the
builder (`apps/web/src/lib/csp.ts`), exported through the `@/lib` barrel, and
applied in one loop by `proxy` to the same response that carries the policy.
Their values are the ticket's, and their syntax is the browser's:

| Header | Value | Why |
| --- | --- | --- |
| `X-Content-Type-Options` | `nosniff` | a response keeps the type it declares, so a JSON or text answer cannot be sniffed into a script |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | a same-origin navigation tells the destination where the visit came from; a cross-origin one carries the origin alone, and a downgrade carries nothing |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | each feature is disabled for the document and its frames in Structured Fields syntax; none of the five appears anywhere in `apps/web/src`, so the header withdraws what the app never asks for |

No feature beyond those five is named, because `()` is an empty allowlist rather
than a default: a feature the header omits keeps the browser's own policy, which
is the state the app has today, and a feature it disables is a promise a future
widget would have to revisit.

### Where the set is set

`buildContentSecurityPolicy` returns the policy string; `proxy` mints the nonce,
sets the policy on the request headers Next parses and on the response the
browser enforces, and writes `SECURITY_HEADERS` onto that response.
`apps/web/next.config.ts` — which this change does not touch, and whose whole
object is `reactCompiler: true` and `transpilePackages: ["@zk-sats/core"]` —
declares no `headers()` entry, so there is one place to read and no second
header to intersect.

"Every document response" is exactly the proxy matcher's scope
(`apps/web/src/proxy.ts`): an app route, `/mock`, and an unmatched path, which are
the three paths `apps/web/playwright/csp.spec.ts` opens. `_next/static`,
`_next/image`, `favicon.ico` and any path carrying a file extension are skipped
by that matcher and carry none of the set, which is the same boundary ADR-0059
drew for the policy.

### How the framed load is observed

The browser case serves its enclosing document from a loopback HTTP server the
test starts on an ephemeral port (`node:http` in
`apps/web/playwright/csp.spec.ts`), frames the running app inside it, and reads
the refusal from the console error that names `frame-ancestors 'none'` and from
the frame URL Chromium leaves at `chrome-error://chromewebdata/`. The same server
answers the page's control child as well — `/control.html`, whose relative `src`
keeps it on the host's origin — and the case waits for `control loaded` to
render before it polls for the refusal, so a harness that cannot carry a frame
at all fails the case instead of passing it vacuously; the describe pins
`retries: 0` so it cannot pass by a retry.

That server writes one header, `content-type: text/html`, and no policy, so the
enclosing document contributes no rule of its own and `frame-ancestors 'none'`
is the only rule left that can refuse the app's frame — which is why the case
reads a console error naming that directive rather than another. The two
app-answered hostnames (`localhost` and `127.0.0.1`) are also declined: the
enclosing document would then be the app itself, whose own `default-src 'self'`
refuses the child as `frame-src`'s fallback, again for a reason other than
`frame-ancestors`.

### What this record declines, and why

- **`X-Frame-Options` beside `frame-ancestors 'none'`.** The guidance pairs the
  two, and the second header is for clients that do not evaluate
  `frame-ancestors`; the browser matrix of `next@16.4.6` does. It would be
  harmless, and it is left out so the framing bound has one rule — the precedent
  ADR-0059 set for `'report-sample'`.
- **`Strict-Transport-Security`.** Its value belongs to whatever terminates TLS,
  not to the app: `includeSubDomains` over a host that also answers plain HTTP is
  irreversible in every browser that has seen it, and setting it from the app
  pins `http://localhost` in development. The ticket's §Out of scope decides
  this, and §Consequences records it as shipped by nobody here.
- **A CSP violation reporting endpoint, `Reporting-Endpoints`, and a
  `report-only` rollout.** `CONTRIBUTING.md` §7.6 bans telemetry, and a reports
  channel is one.
- **Trusted Types (`require-trusted-types-for 'script'`).** Real later work:
  `next-themes` writes its theme bootstrap through React's
  `dangerouslySetInnerHTML`, a string sink Trusted Types blocks, so that write has
  to move first. ADR-0059's hand-off list says it "cannot land in this repository
  until that upstream write changes"; it stays deferred, with no test to hold it.
- **`Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy`,
  `Cross-Origin-Resource-Policy`, Fetch Metadata, Subresource Integrity and
  `Clear-Site-Data`.** None is in ADR-0059's hand-off list or §7.6's bullet, none
  has a site in this app that asks for it, and the ticket names none. They are
  other changes with their own criteria.
- **A second policy header, and `next.config.ts` `headers()`.** ADR-0059
  declined `headers()` for the policy because two `Content-Security-Policy`
  headers are enforced as an intersection, and it would reach the chunks the
  matcher skips, which no unit case under `apps/web/src` can see. The three
  headers stay where a unit table can pin them.

## Consequences

- **Every document response the matcher reaches carries the three headers.**
  `apps/web/src/proxy.test.ts` asserts `nosniff`,
  `strict-origin-when-cross-origin` and the five-feature permissions value on a
  proxied response; `apps/web/playwright/csp.spec.ts` asserts the same three on
  `/`, `/mock` and an unmatched path. A fresh checkout runs the browser half with
  `pnpm --filter @zk-sats/web exec playwright test playwright/csp.spec.ts`, and
  the served headers are visible from `pnpm --filter @zk-sats/web build && pnpm
  --filter @zk-sats/web start` followed by `curl -sD - http://localhost:3000/`.
- **The directive set cannot regress silently.**
  `apps/web/src/lib/csp.test.ts` asserts the whole directive map with `toEqual`,
  naming `frame-ancestors 'none'` and `form-action 'self'` beside every directive
  ADR-0059 shipped, so deleting either fails a case; `pnpm --filter @zk-sats/web
  test:unit` runs it. A `toEqual` over `SECURITY_HEADERS` in the same file names
  each header and its exact value, so removing one — or narrowing the permissions
  value — fails a case rather than leaving a gap.
- **A cross-origin frame is refused.** The framing case in
  `apps/web/playwright/csp.spec.ts` frames the built app from another loopback
  origin and fails unless the console names `frame-ancestors 'none'` and the
  frame is left on Chromium's error document; the control child the same server
  answers fails the case if the harness cannot load a frame at all.
- **The rule §7.6 states is now the set the app ships.** `CONTRIBUTING.md` §7.6
  names the two directives in its directive list, names the three headers with
  their values, and still points at the builder, the proxy and the browser case.
  The section keeps `review` as its oracle because no command reads prose.
- **ADR-0059 is answered, not edited.** Its hand-off sentence and its non-goal
  are quoted in this record's header; its bytes stand, and the index row in
  `docs/design/adr/README.md` is what makes the answer followable.

## Non-goals

- **`Strict-Transport-Security`.** Decided against above, and by the ticket's
  §Out of scope.
- **A reporting endpoint, `Reporting-Endpoints`, and a `report-only` rollout.**
  §7.6 bans telemetry; decided against, not deferred.
- **Trusted Types.** Deferred until the `next-themes` theme write moves; the
  reason is the `dangerouslySetInnerHTML` string sink, not this change's scope.
- **`X-Frame-Options` and the cross-origin trio.** Declined above with their
  reasons; a later change that needs one writes its own record.
- **A second policy header and `next.config.ts` `headers()`.** Declined above;
  the response keeps exactly one `Content-Security-Policy`.
- **Reworking the nonce, the matcher, `connect-src`, the existing directives'
  values, the development `'unsafe-eval'` split, or
  `apps/web/src/instrumentation-client.ts`.** ADR-0059's shape stands; this
  change adds two directives and three headers and moves nothing else.
