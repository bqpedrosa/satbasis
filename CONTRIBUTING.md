# Coding Standards and Guidelines

This guide covers the programming conventions, architectural boundaries, and practices the repository follows. Human contributors and automated agents alike are expected to follow it.

- [1. Branch Naming Convention](#1-branch-naming-convention)
- [2. Commits](#2-commits)
  - [2.1 Atomic Commits](#21-atomic-commits)
  - [2.2 Commit Messages](#22-commit-messages)
- [3. Pull Requests](#3-pull-requests)
  - [3.1 Title Convention](#31-title-convention)
  - [3.2 Work in Progress](#32-work-in-progress)
  - [3.3 Code Reviews and Merging](#33-code-reviews-and-merging)
- [4. Code Standards & Best Practices](#4-code-standards--best-practices)
  - [4.1 Types vs Interfaces](#41-types-vs-interfaces)
  - [4.2 Event Handler Naming](#42-event-handler-naming)
  - [4.3 Pagination Standards](#43-pagination-standards)
  - [4.4 Naming Conventions](#44-naming-conventions)
  - [4.5 Enums vs String Unions and Objects with as const](#45-enums-vs-string-unions-and-objects-with-as-const)
  - [4.6 Named Exports vs Default Exports](#46-named-exports-vs-default-exports)
  - [4.7 Standard API Response Envelope](#47-standard-api-response-envelope)
  - [4.8 Barrel Files](#48-barrel-files)
  - [4.9 Optional Chaining](#49-optional-chaining)
  - [4.10 Comments](#410-comments)
- [5. Workspace Architecture & Boundaries](#5-workspace-architecture--boundaries)
  - [5.1 Workspace Layout](#51-workspace-layout)
  - [5.2 Workspace Imports](#52-workspace-imports)
  - [5.3 Component Placement Rules](#53-component-placement-rules)
  - [5.4 Secret Isolation](#54-secret-isolation)
  - [5.5 Environment Variable Validation](#55-environment-variable-validation)
- [6. Backend Architecture (apps/api)](#6-backend-architecture-appsapi)
  - [6.1 Framework & Runtime](#61-framework--runtime)
  - [6.2 Input Validation with Zod](#62-input-validation-with-zod)
  - [6.3 End-to-End Type Safety (RPC)](#63-end-to-end-type-safety-rpc)
  - [6.4 Error Handling & HTTP Status Codes](#64-error-handling--http-status-codes)
- [7. Frontend Architecture (apps/web)](#7-frontend-architecture-appsweb)
  - [7.1 Route Hierarchy & Domain Colocation](#71-route-hierarchy--domain-colocation)
  - [7.2 UI System & Styling (shadcn/ui + Base UI + Tailwind)](#72-ui-system--styling-shadcnui--base-ui--tailwind)
  - [7.3 Data Fetching via Hono RPC & TanStack Query](#73-data-fetching-via-hono-rpc--tanstack-query)
  - [7.4 Server Component Guardrails](#74-server-component-guardrails)
  - [7.5 Internationalization (i18n)](#75-internationalization-i18n)
  - [7.6 Privacy & Client-Side Constraints](#76-privacy--client-side-constraints)
- [8. Testing Standards](#8-testing-standards)
  - [8.1 Unit Testing (Vitest)](#81-unit-testing-vitest)
  - [8.2 Integration & E2E Testing (Playwright)](#82-integration--e2e-testing-playwright)
  - [8.3 API Mocking (MSW)](#83-api-mocking-msw)
  - [8.4 Test Code Conventions](#84-test-code-conventions)
  - [8.5 Deriving Tests from the Design Context](#85-deriving-tests-from-the-design-context)
- [9. Tooling & Quality Standards](#9-tooling--quality-standards)
  - [9.1 Linting and Formatting](#91-linting-and-formatting)
  - [9.2 Type Checking](#92-type-checking)
- [10. Versioning](#10-versioning)

---

## 1. Branch Naming Convention

New branches must follow the structure:
`{type}/{description-in-kebab-case}`

Allowed types: `feat`, `fix`, `chore`, `refactor`, `docs`, `test`, `perf`.

- **Valid:** `feat/exchange-order-routing`, `fix/cursor-drift-detection`
- **Invalid:** `feature/newOrder`, `fix_order_12`

---

## 2. Commits

### 2.1 Atomic Commits

- Commits are atomic: one logical responsibility each.
- Avoid committing code that breaks builds, type checks, or tests across any workspace package.

### 2.2 Commit Messages

All commit messages must follow the Conventional Commits specification:

```text
<type>[optional scope]: <description>

[optional body]
[optional footer(s)]

```

- **Type:** `feat`, `fix`, `chore`, `refactor`, `perf`, `test`, `docs`.
- **Scope:** Workspace or domain (e.g., `web`, `api`, `deps`, `orders`, `ui`).
- **Description:** Imperative, present tense, lowercase, no trailing period.
- **Body:** Line-wrapped at 72 characters. Focus on context and motivation.
- **Footer:** Footers are optional and carry issue references or breaking-change notes. A co-author or generated-by trailer is never added, including by amending a message after the fact.
- **Enforced:** the `Commit messages` check runs `node scripts/check-commits.mjs <base>..<head>` on every pull request, or `pnpm check:commits` locally. Type, scope, description and footer breaches fail it; a body over 72 characters reports a warning and does not.

---

## 3. Pull Requests

### 3.1 Title Convention

Pull Request titles must match the Conventional Commit format:
`<type>[optional scope]: <description>`

- **Example:** `feat(api): add hmac signing for exchange order gateway`
- **Enforced:** the `Pull request description` check validates the title against the rules in §2.2, and requires acceptance criteria in the description whenever the change touches `apps/*/src`, `packages/*/src` or `scripts/`. Run it locally with `pnpm check:pr`.

### 3.2 Work in Progress

Open a draft PR while a change is in progress, and mark it ready for review once local tests and type checks pass.

### 3.3 Code Reviews and Merging

- Use `git commit --fixup` during review iterations, and squash fixups before merging.
- Merge once discussions are resolved and CI passes.
- When the `ai-review` label is present, the AI review check must pass with no `Hard` findings before merge. See [docs/agents/pr-review-agent.md](docs/agents/pr-review-agent.md).

---

## 4. Code Standards & Best Practices

### 4.1 Types vs Interfaces

- Use `type` for unions, primitives, intersections, and React component props:

```typescript
type ButtonProps = {
  label: string;
  variant: "primary" | "secondary";
};

```

- Use `interface` strictly when defining extensible object contracts that require declaration merging.

### 4.2 Event Handler Naming

- **Props / Definitions:** Prefix with `on` (e.g., `onOrderSubmit`, `onWalletConnect`).
- **Implementations / Handlers:** Prefix with `handle` (e.g., `handleOrderSubmit`, `handleWalletConnect`).

### 4.3 Pagination Standards

#### 1. Offset Pagination

Used for static administrative tables and catalogs where direct page jumping is required.

- **Request Query Parameters:**
- `page`: 1-based index (`number`). Default: `1`.
- `pageSize`: Items per page (`number`). Default: `20`, Max: `100`.

- **Response Envelope:**

```typescript
type PaginatedResponse<T> = {
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
};

```

#### 2. Cursor Pagination

Mandatory for high-frequency or real-time event feeds (blocks, orders, transactions).

- **Request Query Parameters:**
- `cursor`: Opaque identifier or timestamp pointer (`string | null`).
- `limit`: Items per batch (`number`). Default: `20`, Max: `100`.
- `direction`: `"forward" | "backward"`. Default: `"forward"`.

- **Response Envelope:**

```typescript
type CursorPaginatedResponse<T> = {
  data: T[];
  pagination: {
    nextCursor: string | null;
    prevCursor: string | null;
    hasNextPage: boolean;
  };
};

```

### 4.4 Naming Conventions

- **Files & Directories:** `kebab-case` (e.g., `exchange-client.ts`, `order-table/`).
- **React Components:** `PascalCase` (e.g., `OrderTable`).
- **Functions & Variables:** `camelCase` (e.g., `signPayload`, `activeBalance`).
- **Constants & Environment Variables:** `SCREAMING_SNAKE_CASE` (e.g., `MAX_RETRY_LIMIT`, `MOCK_HEALTH`). This covers static data and configuration values, including frozen objects and tuples. Functions, Zod schemas, clients and app/router instances stay `camelCase` even when declared with `const`.

### 4.5 Enums vs String Unions and Objects with `as const`

- Do not use TypeScript `enum`.
- Use string literal unions for discrete type variants:

```typescript
type OrderSide = "buy" | "sell";

```

- Use frozen objects (`as const`) when runtime mapping, iteration, or key reflection is needed:

```typescript
const ORDER_STATUS = {
  Pending: "pending",
  Filled: "filled",
  Cancelled: "cancelled",
} as const;

type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];

```

### 4.6 Named Exports vs Default Exports

- Use named exports for components, functions, hooks, helpers, and schemas.
- Declare them as `export const name = (...) => …` rather than a `function` declaration, which is fine where hoisting or recursion needs it.
- Default exports are for framework entry points that require one — Next.js `page.tsx`, `layout.tsx`, `route.ts`, `error.tsx`, which keep `export default function`. Everything else on the module is a named export.

### 4.7 Standard API Response Envelope

All non-paginated backend responses must adhere to a standard envelope structure:

```typescript
type ApiResponseSuccess<T> = {
  success: true;
  data: T;
};

type ApiResponseError = {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

type ApiResponse<T> = ApiResponseSuccess<T> | ApiResponseError;

```

### 4.8 Barrel Files

- A module exposes its public surface through an `index.ts` barrel, and consumers import from it (`@/components/ui`, `@zk-sats/core`) rather than an internal path (`@/components/ui/button`). This keeps import paths stable when files move or split.
- A test imports its subject by relative path, because it sits beside it (§8.1).
- Import a `"use client"` module by its own path instead of re-exporting it through a shared barrel, so the barrel stays safe for a server component to import. This applies to client consumers too, and it is why `apps/web/src/components` has no wholesale barrel.
- Inside a module, import siblings relatively (`./button`) to keep the barrel acyclic.
- Package entry points must not run bootstrap work or acquire long-lived resources on import; that belongs in a runtime entry such as `apps/api/src/server.ts`. One-shot fail-fast config parsing (`envSchema.parse(process.env)`, §5.5) is fine at startup, but a types-only contract package such as `@zk-sats/api` should export types only, so `import type` stays erased.

### 4.9 Optional Chaining

- **Prefer an optional chain over a null check that only guards a dereference of the same value.** Write `value?.length !== expected`, not `value === null || value.length !== expected`. SonarQube reports this as `typescript:S6582`, which Biome does not cover, so it is a review responsibility rather than a lint failure.

### 4.10 Comments

- **No comments in application or package source.** `apps/*/src` and `packages/*/src` say what they do; anything needing explanation belongs in the commit message, the pull request description, or a document under `docs/`. This binds the diff: do not add a comment, and remove one on a line you are already changing.
- **Build tooling, CI and shell scripts are the exception.** `scripts/`, `.github/` and `*.sh` keep a short comment where the reason for something non-obvious would otherwise be lost, such as why a step is skipped or why a value is what it is. A comment that restates the code is still not wanted.
- **Vendored output keeps what it ships with.** `apps/web/src/components/ui` is shadcn CLI output (§8.1), not ours to reformat.

---

## 5. Workspace Architecture & Boundaries

```text
.
├── apps/
│   ├── api/                # Hono HTTP backend (stateless relay: price provider, node bridge)
│   └── web/                # Next.js frontend (UI, local persistence, wallet derivation)
└── packages/
    └── core/               # Pure domain logic (schemas, parsing, derivation, FIFO)

```

### 5.1 Workspace Layout

- `apps/api`: Runs as an independent, stateless service. Holds only server-side configuration such as relay and price-provider endpoints. It has no database, persists no ledger, and never receives the user's exchange key or wallet descriptor. Any valuation it computes is transient.
- `apps/web`: Owns the on-device experience: UI, local persistence and local address derivation, plus direct read-only exchange calls. The user's own credentials stay on-device.
- `packages/core`: Pure domain logic. Framework-, DOM- and storage-agnostic. It declares the persistence port, and must not import from `apps/*`, from `dexie`, or from any browser or Node built-in.
- `apps/web/src/lib/db`: The only module permitted to import `dexie`. Browser-only, guarded with `import "client-only"` so it throws if it reaches a Server Component, and never imported by a domain module.
- UI component primitives reside directly inside `apps/web/src/components/ui`.

### 5.2 Workspace Imports

- Cross-app imports between `apps/web` and `apps/api` are restricted to TypeScript type definitions only (`import type { AppType } from "@zk-sats/api"`).
- A type-only import is erased at build time, so it does not by itself pull backend code into `apps/web`. Keep the `@zk-sats/api` entry types-only (§4.8) so this stays true even if a value import is introduced by mistake.
- Avoid reaching across app boundaries with relative paths (`../../apps/*`); import through the workspace package instead.

### 5.3 Component Placement Rules

- **`apps/web/src/components/ui`**: Vendored, presentational primitives generated and managed via **shadcn/ui** using **Base UI**. It is the only home for shadcn CLI output; hand-written or composed components never go here and belong in `apps/web/src/components` or a route's `_components` folder.
- **`apps/web/src/components`**: Shared application layouts, navigation shells, and app-wide providers (for example the theme provider).
- **`apps/web/src/app/**/_components`**: Feature-specific components strictly bound to a single domain entity.

### 5.4 Secret Isolation

Secrets fall into two categories, with opposite rules.

**Operator secrets.** Anything the deployment owns rather than the user: exchange keys issued to the service rather than to the user, signing keys, backend database credentials, infrastructure tokens.

- Never exist, be imported, or be bundled within `apps/web`.
- `apps/web` never declares environment variables for them.
- Any call the operator makes to an exchange on its own behalf executes inside `apps/api`.

**User-owned credentials.** Secrets the user supplies that grant access only to that user's own data: a read-only exchange API key, a wallet descriptor, a backup passphrase. Held client-side by design; `apps/api` never persists them and never writes them to a log.

- **The user's exchange key never leaves the device.** A read-only exchange key is entered in `apps/web`, used from the browser, is never sent to `apps/api`, persisted server-side, or logged, and is transmitted only to the party that issued it.
- **The wallet descriptor is never transmitted at all.** Address derivation is local; only individual addresses are ever queried.
- **No spending secrets.** No seed phrase, no `xprv`, and no passphrase capable of authorising a transaction. Watch-only, always.
- `apps/api` holds only server-side configuration the browser cannot. It never persists a user's exchange key, ledger, address history or descriptor.
- `apps/web` must not declare environment variables for backend secrets: anything bundled into the browser is public by definition. A user-supplied credential is never a build-time secret.
- Credentials are never rendered, logged, or placed in the TanStack Query cache (§7.6).
- Anything that leaves the browser as a backup is encrypted with a passphrase-derived key first.

### 5.5 Environment Variable Validation

- Raw `process.env` access without schema parsing is prohibited.
- Each application must parse and validate environment variables at startup using Zod schemas.

```typescript
import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(4000),
  UPSTREAM_TIMEOUT_MS: z.coerce.number().default(10_000),
});

export const env = envSchema.parse(process.env);

```

---

## 6. Backend Architecture (apps/api)

### 6.1 Framework & Runtime

The backend service is built with **Hono**, running on Node.js using web-standard `Fetch`, `Request`, and `Response` interfaces.

### 6.2 Input Validation with Zod

Every endpoint accepting query parameters, route parameters, or request bodies must validate payloads using `@hono/zod-validator`.

```typescript
import { z } from "zod";

export const createOrderSchema = z.object({
  symbol: z.enum(["BTC-USDT", "BTC-EUR"]),
  amount: z.number().positive(),
  side: z.enum(["buy", "sell"]),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

```

Query parameters arrive as strings. Do not use `z.coerce.boolean()` to parse a boolean flag: it applies JavaScript `Boolean(...)`, so `Boolean("false")` is `true`. Use `z.stringbool()` (Zod 4) or an explicit enum with a transform.

### 6.3 End-to-End Type Safety (RPC)

The root Hono application must chain route definitions and export its composite application type for client consumption:

```typescript
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { createOrderSchema } from "./schemas/order";

export const app = new Hono()
  .basePath("/api/v1")
  .post("/orders", zValidator("json", createOrderSchema), async (c) => {
    const data = c.req.valid("json");
    return c.json({ success: true, data: { id: "ord_123", ...data } }, 201);
  });

export type AppType = typeof app;

```

### 6.4 Error Handling & HTTP Status Codes

- Return semantic HTTP status codes (`400` for bad inputs, `401` for unauthorized, `403` for forbidden, `404` for missing records, `429` for rate limits, `500` for internal failures).
- All error responses must conform to the `ApiResponseError` schema.

### 6.5 Feature & Endpoint Structure

Organise `apps/api` by feature (domain), not by technical layer. Each feature owns its schemas and its route. There are no global `controllers/`, `services/`, `dtos/` or `repositories/` folders.

```text
apps/api/src/
├── app.ts                    # composes middleware and mounts features; exports AppType
├── server.ts                 # runtime bootstrap (serve)
├── index.ts                  # public types barrel
├── lib/                      # cross-cutting helpers (api-response, env, errors when needed)
└── features/
    └── health/
        ├── health.schema.ts     # request/response Zod schemas + inferred types
        ├── health.route.ts      # Hono route handler (validate -> respond)
        ├── health.test.ts
        └── index.ts             # feature barrel
```

**Schemas are the DTOs.**

- Define request and response payloads as Zod schemas and derive their types with `z.infer`. The schema file is the DTO; do not hand-write an interface or type that mirrors a schema.
- Name schemas `<name>QuerySchema`, `<name>RequestBodySchema`, `<name>ResponseSchema` and export the inferred types as `<Name>Query`, `<Name>RequestBody`, `<Name>Response`.
- The response schema is the single source of truth for the endpoint payload. Annotate the handler payload with the inferred type so the compiler enforces it. There is no separate runtime response-validation step for now.

**Routes stay thin.**

A route validates input, delegates, and returns the `ApiResponse` envelope (`§4.7`). Extract a `<name>.service.ts` into the feature folder when any of these is true:

- the logic is shared by two or more routes;
- it performs side effects (exchange calls, signing, database access);
- it is too long to read at a glance.

Do not create empty service files "for later", and add a repository layer only once the app owns a database.

**Centralise errors.**

- Schema-validation failures belong to `@hono/zod-validator`'s error hook, which returns the `ApiResponseError` envelope with a `400` (`§6.2`). That is middleware, not a domain error, and is not "hand-rolled".
- When a route or service first needs to signal a domain failure, add `lib/errors.ts`: an `AppError` base plus subclasses that carry `code`, `status` and optional `details`. Do not create the file before there is a domain error to throw.
- Routes and services `throw` these errors; `app.onError` maps an `AppError` to `apiResponseError(code, message, details)` with its status, and falls back to a `500 INTERNAL_SERVER_ERROR` for anything else. Do not hand-roll status codes or error envelopes for domain failures inside individual handlers (`§6.4`).

**Keep the RPC chain intact.**

- Each feature exports a chained `Hono` instance (`.get(...)`, `.post(...)`) and is mounted on the root app with `.route(...)`.
- `app.ts` keeps `export type AppType = typeof app`. Breaking the chain, or wrapping handlers in an untracked helper, erases the client's inferred types (`§6.3`).

**Keep runtime schemas shared deliberately.**

- Endpoint DTOs and the `§4.3`/`§4.7` envelopes live in `apps/api`; `apps/web` imports only inferred types from it (`§5.2`).
- Domain schemas live in `packages/core` (`@zk-sats/core`): `LedgerEvent`, `Source`, `Wallet`, `Address`, `Utxo`, and the price and portfolio types. `apps/api` response schemas compose these rather than mirroring them, and `apps/web` may import the core runtime schemas. This is ADR-0006's exception to "runtime schemas live in `apps/api`".
- Move a runtime schema into `packages/core` when it is a domain concept, not when a second consumer appears. Transport and envelope concerns stay in `apps/api`.

---

## 7. Frontend Architecture (apps/web)

### 7.1 Route Hierarchy & Domain Colocation

Folder structures inside `apps/web/src/app/` map directly to URLs. Colocate private components and domain helpers using folders prefixed with `_`.

A route may exist as a placeholder before its screen lands. Keep placeholders minimal and leave them un-abstracted; the screen that owns the route replaces them.

```text
apps/web/src/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   ├── loading.tsx
│   ├── error.tsx
│   │
│   ├── orders/
│   │   ├── page.tsx
│   │   ├── [orderId]/
│   │   │   ├── page.tsx
│   │   │   └── _components/
│   │   ├── _components/
│   │   └── _lib/
│   │
│   └── explorer/
│       ├── page.tsx
│       ├── [txid]/
│       │   └── page.tsx
│       └── _components/
│
├── components/
│   └── ui/
├── hooks/
└── lib/

```

### 7.2 UI System & Styling (shadcn/ui + Base UI + Tailwind)

The frontend uses **Tailwind CSS** with **shadcn/ui** components built on **Base UI** headless primitives.

- **Component Installation:** Add primitives using the shadcn CLI inside `apps/web`:

```bash
pnpm dlx shadcn@latest add <component-name>

```

- **Primitive Engine:** Driven by **Base UI** primitives with native CSS animations and clean React 19 support.
- **Design Preset:** Standardized on the **Nova** preset, utilizing **Lucide** icons and **Geist** typography.
- **Location:** All UI primitives live in `apps/web/src/components/ui`.
- **Zero Runtime Overhead:** Do not introduce runtime CSS-in-JS solutions (such as Emotion or styled-components).
- **Class Merging:** Merge conditional classes with `cn()` from `@/lib/utils` (the alias re-exports the `cn` package, a drop-in for `clsx` + `tailwind-merge`):

```typescript
export { cn } from "cn";

```

- **React Imports:** Import the members you use by name (`import { useState, type ReactNode } from "react"`), rather than `import * as React` or `React.` in a component.
- **Read-only Props:** Declare props as `Readonly<Props>`, inline or as an intersection; components do not mutate them.
- **Generated Primitives:** Normalize shadcn CLI output to the rules above before committing it, and keep the file vendored and presentational. When a primitive needs behavior we own, compose it in `apps/web/src/components` instead of editing `components/ui`.

- **Separation of Concerns:** Components inside `components/ui/` stay presentational. Business logic, data fetching, and route states belong outside it.

### 7.3 Data Fetching via Hono RPC & TanStack Query

Network calls use Hono's RPC client (`hc`) integrated with **TanStack Query** for client-side caching, polling, and mutation tracking.

To prevent repetitive status checking and error parsing in every `queryFn`, all RPC calls must be wrapped in a shared utility that evaluates the HTTP status, parses the standard `ApiResponse` envelope, and throws a typed error on failure.

#### 7.3.1 Shared Client and Error Wrapper (`apps/web/src/lib/api-client.ts`)

```typescript
import type { ApiResponse, AppType } from "@zk-sats/api";
import { hc } from "hono/client";
import { env } from "./env";

export const apiClient = hc<AppType>(env.NEXT_PUBLIC_API_URL);

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function unwrapApi<T>(
  request: Promise<{
    ok: boolean;
    status: number;
    json: () => Promise<ApiResponse<T>>;
  }>,
): Promise<T> {
  const res = await request;
  const payload = await res.json();

  if (!res.ok || !payload.success) {
    throw new ApiError(
      res.status,
      payload.error?.code ?? "UNKNOWN_ERROR",
      payload.error?.message ?? "An unexpected API error occurred",
    );
  }

  return payload.data;
}

```

Typing the request as `Promise<{ json: () => Promise<ApiResponse<T>> }>` is what lets `T` infer from the RPC response. Never type `json` as `Promise<unknown>` (it forces `T` to `unknown`) and never pass an explicit type argument at the call site.

#### 7.3.2 Component Consumption

```typescript
import { useQuery } from "@tanstack/react-query";
import { apiClient, unwrapApi } from "@/lib";

export function useOrders() {
  return useQuery({
    queryKey: ["orders"],
    queryFn: () => unwrapApi(apiClient.api.v1.orders.$get()),
  });
}

```

The endpoint payload type flows from `$get()` through `unwrapApi`, so `data` is fully typed without naming the payload type by hand. Import the wrapper from the `@/lib` barrel, never the internal file path (§4.8).

#### 7.3.3 One Hook per File

A React Query hook is its own module: one hook per file, named after the hook (`use-sources.ts` exports `useSources`), with a colocated test file (`use-sources.test.tsx`). A file that exports several hooks hides which one a failing test belongs to, and makes an import read as a group rather than as an individual dependency.

Composition belongs in the component, not in the hook module. A hook that wraps other hooks — `useSourceIntake` calling `useAddSource`, say — is still one hook and still gets one file.

### 7.4 Server Component Guardrails

- Any server-side utility or data fetcher in `apps/web` must declare `import "server-only";` at the top of the file.
- Server Actions must not perform direct exchange trading or secret management; all operations must route through `apps/api`.

### 7.5 Internationalization (i18n)

All user-facing text in `apps/web` goes through **`next-intl`**; avoid hardcoded strings in components. Keeping strings in the dictionary is what makes a new locale a new file rather than a refactor. English (`en`) is the only locale shipped today; Portuguese (`pt`) is planned.

Asset units and tickers are the exception. `sats`, `BTC`, `Bitcoin` and the Bitcoin glyph `₿` read the same in every locale — they are units and proper nouns, not copy — so they may appear literally in a component (a formatted amount followed by `sats`, for example). Fiat currency symbols and all number formatting still come from `Intl` through `@/lib`, and every other user-facing string still goes through the dictionary.

#### 7.5.1 Dictionary Placement (`apps/web/messages/en.json`)

```json
{
  "Orders": {
    "title": "Order History",
    "fetchError": "Failed to load your recent transactions."
  }
}

```

#### 7.5.2 Component Consumption

Use `getTranslations` for Server Components and `useTranslations` for Client Components.

```typescript
import { getTranslations } from "next-intl/server";

export async function OrdersHeader() {
  const t = await getTranslations("Orders");

  return (
    <header>
      <h1>{t("title")}</h1>
    </header>
  );
}

```

### 7.6 Privacy & Client-Side Constraints

These keep the trust model in `README.md` and §5.4 true at runtime.

- **No third-party scripts and no analytics.** No external script tags, no tag managers, no telemetry. A strict Content-Security-Policy is part of the design, not a later hardening task.
- **Secrets are never rendered, logged, or cached.** A credential must not reach a rendered node, a log sink, an error reporter, or the TanStack Query cache. Read it from the local store at the call site and keep it out of every derived structure.
- **Drag-and-drop is never the only way to supply a file.** Every dropzone pairs with a real `<input type="file">` that is operable by keyboard alone.

---

## 8. Testing Standards

### 8.1 Unit Testing (Vitest)

- **Scope:** Business logic, Zod schemas, Hono route handlers, utility functions, hooks and shared UI components.
- **Placement:** Put test files next to their implementation files using the `.test.ts` or `.spec.ts` suffix.
- **Execution:** Run via `pnpm test:unit` configured to execute Vitest across workspaces.
- **Generated code:** shadcn CLI output under `apps/web/src/components/ui` is vendored, so it is excluded from the unit coverage floor and exercised through composition and the Playwright shell suite instead. Exclusion from the floor is not a ban on tests: anything carrying behavior we own, or that is cheap to isolate (a hook, for example), is tested directly and stays inside the floor. Everything outside `components/ui` keeps the floor.

### 8.2 Integration & E2E Testing (Playwright)

- **Scope:** Critical user flows (e.g., wallet connections, data table interactions, simulated API failures).
- **Placement:** All E2E test files must remain completely isolated from unit tests, placed inside the `apps/web/playwright/` directory.
- **Execution:** Run via `pnpm test:integration`.

### 8.3 API Mocking (MSW)

Network mocking for tests and isolated local development must be handled by **Mock Service Worker (MSW)**. We intercept HTTP requests at the network level rather than polluting React components or TanStack Query hooks with fake data logic.

#### 8.3.1 Handler Definitions (`apps/web/src/mocks/handlers.ts`)**

Mock responses follow the `ApiResponse` envelope defined in the architectural standards.

```typescript
import { http, HttpResponse } from "msw";

export const handlers = [
  http.get("*/api/v1/orders", () => {
    return HttpResponse.json({
      success: true,
      data: [
        {
          id: "ord_mock_1",
          symbol: "BTC-USDT",
          amount: 0.5,
          side: "buy",
        },
      ],
    });
  }),
];

```

### 8.3.2 Mocking Rules

- **Integration Tests (Playwright):** Use MSW inside the Playwright test setup to simulate exchange failures, rate limits, and successful trades without hitting the real `apps/api` service.
- **No Inline Component Mocks:** Never write conditional logic like `if (process.env.MOCK) return FAKE_DATA;` inside UI components or API clients. Rely purely on MSW's network interception.

### 8.4 Test Code Conventions

Tests are code and are held to the same naming (`§4.4`), formatting (`§9.1`) and type-checking (`§9.2`) standards as application code; they are not exempt. Three rules differ.

- **Imports.** A colocated test imports its subject by relative path (`./use-health`, `./health.route`). It may also import the composition root (`../../app`) to assert cross-cutting behaviour that exists only at the app level — CORS, 404 handling, the error envelope. The root is not a package barrel, so this is not a `§4.8` breach. A test does not import a sibling module's internals when a barrel already exposes them: take every symbol you can from the barrel and keep an internal path only for one it withholds, such as `resetSourcesStore`.
- **Fixtures.** A test never uses a credential literal shaped like a real provider's, such as `sk_live_…`. The secret scan walks the entire history, so one such string fails the build for every later pull request, not only the one that added it. Use an obvious placeholder of the length the code under test needs, and annotate the single line with `gitleaks:allow` on the rare occasion a value has to look real.
- **Helpers.** Extract mechanical boilerplate — narrowing an `ApiResponse`, repeating the same envelope assertion — into a local helper once it appears three or more times. Move it to `src/test/` when a second test file needs it; test helpers are imported by relative path and never re-exported from a production barrel. Prefer clarity over DRY for descriptive setup.
- **Waits.** Synchronising with the test runner (`await waitFor(…)`, `await screen.findBy…`) is mechanics, not shared boilerplate, and a repeated readiness wait does not need extracting. The helper rule still applies to assertions about the subject.

### 8.5 Deriving Tests from the Design Context

A test is derived from the design, never from the implementation. A test written against the code it accompanies can only confirm what that code already does, so the two share whatever the code got wrong. Coverage does not catch this: `packages/core` has sat above 97% statement coverage with a merge rule the ADRs state having no assertion at all.

- **Source.** Every test case is traceable to a decision or a specification line: an ADR under `docs/design/adr/`, or a document under `docs/design/` — `glossary.md`, `strike-csv.md`, or a field list. Where the design context is silent about behaviour a change introduces, that is a spec gap. Raise it; do not record the implementation's behaviour as the expectation.
- **Per-field criteria.** Any data structure the change stores, parses or transports gets one criterion per field the specification describes: which side wins when both carry a value, what happens when one side omits it, and what a `null` means. Field semantics, not field presence, is where re-import and merge defects hide.
- **Seams.** Test at a seam agreed while the spec was written, before any code existed. Prefer an existing seam to a new one, and the highest seam that reaches the behaviour.
- **Unit or scenario.** Each criterion says where it is verified: `unit` for behaviour under §8.1, or `scenario` for a user-visible flow under §8.2. A criterion with neither is unfinished.
- **A floor, not a ceiling.** The criteria are the minimum a change must show. Behaviour found while implementing is added to them; it does not fall outside the list.
- **Mutation.** Mutation testing answers what the criteria cannot: which behaviour nothing asserts. The `Mutation (changed files)` workflow runs it on the pull request and reports the survivors. Locally, `pnpm --filter @zk-sats/core exec stryker run stryker.pull-request.config.json --mutate "<changed files>"`. Every survivor is either a missing assertion or a recorded decision that it is equivalent or unreachable. `packages/core/stryker.config.json` carries `thresholds.break`, which gates the full suite; raise it when the score improves, and never lower it to land a change.
- **Traceability.** The criteria a change is judged by belong in the pull request description under `Acceptance criteria` (§3). The review's Spec axis reads the description, not the issue tracker, so criteria that live only on an issue are not enforced.
- **Coverage is not assertion strength.** The floors in `packages/core/vitest.config.ts` prove that a line executed. They say nothing about whether anything is checked.

Do not chase a mutation score of 100%: some mutants behave identically to the original and no test can kill them. [docs/agents/test-strategy.md](docs/agents/test-strategy.md) records which oracle is responsible for what.

---

## 9. Tooling & Quality Standards

### 9.1 Linting and Formatting

The repository uses **Biome** for formatting and static analysis:

```bash
pnpm biome check --write .

```

`pnpm lint` runs Biome and then `scripts/check-boundaries.mjs`, a small
script that enforces the import-shape rules mechanically so a violation fails
before review:

- a barrel must not re-export a `"use client"` module (§4.8);
- production code takes its symbols from the barrel and may use a module's own
path only for a `"use client"` module (§4.8); the vendored `components/ui`
primitives and the mock setup are exempt;
- production code must not import `@/mocks` (§8.3.2) — the sole exception,
the mock composition root, is allowlisted in the script;
- a test must take a barrel-exposed symbol from the barrel (§8.4).

Run it on its own with `pnpm check:boundaries`.

### 9.2 Type Checking

Ensure zero TypeScript errors across all workspace packages:

```bash
pnpm turbo run typecheck

```

---

## 10. Versioning

This project strictly adheres to [Semantic Versioning (SemVer)](https://semver.org/): `MAJOR.MINOR.PATCH`.

- **MAJOR:** Breaking changes across public API boundaries or workspace contracts.
- **MINOR:** Backwards-compatible features and non-breaking route extensions.
- **PATCH:** Backwards-compatible bug fixes and security patches.
